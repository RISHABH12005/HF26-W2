import base64
import io
import json
import unittest
import threading
import socket
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from tools import extract, html_text, public_ip, fetch_bytes, github, compatible, ollama_native, raster_image
from bridge import handler

class ToolsTests(unittest.TestCase):
    def test_html(self):
        self.assertEqual(html_text("<h1>Title</h1><script>bad()</script><p>Read &amp; learn</p>"),"Title\nRead & learn")
    def test_ip(self):
        for val in ("127.0.0.1","169.254.169.254","10.0.0.1","::1","100.64.0.1","224.0.0.1","192.168.1.1"):
            self.assertFalse(public_ip(val), val)
        self.assertTrue(public_ip("8.8.8.8"))
        with self.assertRaises(ValueError):
            fetch_bytes("https://127.0.0.1/")
        with self.assertRaises(ValueError):
            fetch_bytes("http://example.com/")
    def test_text_file(self):
        data = {"kind":"file","name":"hello.md","data":base64.b64encode(b"Hello world").decode()}
        self.assertEqual(extract(data)["text"],"Hello world")
        with self.assertRaises(ValueError):
            extract({**data,"name":"hello.exe"})
    def test_ocr_real_image(self):
        import shutil
        from PIL import Image, ImageDraw, ImageFont
        if not shutil.which("tesseract"):
            self.skipTest("Tesseract not installed")
        image = Image.new("RGB",(900,200),"white")
        ImageDraw.Draw(image).text((20,30),"MAVLink telemetry",font=ImageFont.truetype("DejaVuSans.ttf",48),fill="black")
        buf=io.BytesIO(); image.save(buf,format="PNG")
        result=extract({"kind":"file","name":"sample.png","data":base64.b64encode(buf.getvalue()).decode()})
        self.assertIn("telemetry",result["text"].lower())
    def test_raster_decoder_matches_extension_and_normalizes_mode(self):
        from PIL import Image
        buf=io.BytesIO()
        Image.new("L", (20, 10), 128).save(buf, format="PNG")
        with raster_image("image.png",buf.getvalue()) as image:
            self.assertEqual(image.mode,"RGB")
            self.assertEqual(image.size,(20,10))
        with self.assertRaises(ValueError):
            raster_image("image.tiff",buf.getvalue())
        with self.assertRaises(ValueError):
            raster_image("image.png",b"not an image")

    def test_pdf_real(self):
        # Build a small PDF with a literal text stream.
        from pypdf import PdfWriter
        from pypdf.generic import NameObject, DictionaryObject, DecodedStreamObject
        writer=PdfWriter(); page=writer.add_blank_page(width=400,height=400)
        font=DictionaryObject({NameObject("/Type"):NameObject("/Font"),NameObject("/Subtype"):NameObject("/Type1"),NameObject("/BaseFont"):NameObject("/Helvetica")})
        page[NameObject("/Resources")]=DictionaryObject({NameObject("/Font"):DictionaryObject({NameObject("/F1"):font})})
        stream=DecodedStreamObject(); stream.set_data(b"BT /F1 20 Tf 30 300 Td (Test PDF information) Tj ET")
        page[NameObject("/Contents")]=writer._add_object(stream)
        out=io.BytesIO(); writer.write(out)
        result=extract({"kind":"file","name":"sample.pdf","data":base64.b64encode(out.getvalue()).decode()})
        self.assertIn("Test PDF information",result["text"])
    def test_github_mock(self):
        def respond(url, **kwargs):
            if url.endswith("/contents"): value=[{"type":"file","path":"README.md"}]
            elif url.endswith("/readme"): value={"content":base64.b64encode(b"Readme content").decode()}
            else: value={"full_name":"owner/repo","default_branch":"main"}
            return json.dumps(value).encode(),"application/json"
        with patch("tools.fetch_bytes", side_effect=respond) as mock:
            self.assertIn("Readme content",github("https://github.com/owner/repo"))
            self.assertTrue(all(call.args[0].startswith("https://api.github.com/repos/owner/repo") for call in mock.call_args_list))
    def test_compatible_mock(self):
        with patch("tools.fetch_bytes", return_value=(b'{"data":[{"id":"local-model"}]}',"application/json")) as mock:
            result=compatible({"baseUrl":"http://127.0.0.1:1234/v1","apiKey":""},"models")
            self.assertEqual(result["models"][0]["billing"],"local")
            self.assertTrue(mock.call_args.kwargs["local"])
    def test_compatible_arbitrary_base_path(self):
        with patch("tools.fetch_bytes", return_value=(b'{"data":[{"id":"model"}]}',"application/json")) as mock:
            result=compatible({"baseUrl":"https://example.com/api/openai","apiKey":"test"},"models")
            self.assertEqual(result["models"][0]["id"],"model")
            self.assertEqual(mock.call_args.args[0],"https://example.com/api/openai/models")
            self.assertEqual(mock.call_args.kwargs["headers"]["Authorization"],"Bearer test")
        for url in ["http://example.com/v1","https://example.com/v1?key=x","https://user:pass@example.com/v1"]:
            with self.assertRaises(ValueError): compatible({"baseUrl":url,"apiKey":"test"},"models")
    def test_native_ollama_chat_and_context(self):
        def fake(url, **kw):
            self.assertTrue(kw["local"])
            if url.endswith("/api/chat"):
                self.assertEqual(kw["method"],"POST")
                self.assertFalse(json.loads(kw["payload"])["stream"])
                return b'{"message":{"content":"ok"},"prompt_eval_count":200,"eval_count":20}', "application/json"
            if url.endswith("/api/ps"):
                return b'{"models":[{"name":"demo:7b","context_length":4096}]}', "application/json"
            return b'{"models":[{"name":"demo:7b"}]}',"application/json"
        with patch("tools.fetch_bytes",side_effect=fake) as mock:
            result = ollama_native({"baseUrl":"http://127.0.0.1:11434","model":"demo:7b","messages":[{"role":"user","content":"hi"}]},"chat")
            self.assertEqual(result["context_length"],4096)
            self.assertEqual(result["prompt_eval_count"],200)
            self.assertEqual(ollama_native({"baseUrl":"http://127.0.0.1:11434"},"models")["models"][0]["name"],"demo:7b")
            count=mock.call_count
            with self.assertRaises(ValueError):
                ollama_native({"baseUrl":"https://example.com"},"models")
            self.assertEqual(mock.call_count,count)
    def test_native_stop_unloads_only_selected_model(self):
        with patch("tools.fetch_bytes",return_value=(b'{"done":true,"done_reason":"unload"}',"application/json")) as mock:
            result=ollama_native({"model":"demo:7b"},"stop")
            self.assertEqual(result,{"done":True})
            self.assertEqual(mock.call_args.args[0],"http://127.0.0.1:11434/api/generate")
            self.assertEqual(json.loads(mock.call_args.kwargs["payload"]),{"model":"demo:7b","keep_alive":0,"stream":False})
    def test_bridge_abort_closes_upstream_connection(self):
        ready, closed = threading.Event(), threading.Event()
        class Upstream(BaseHTTPRequestHandler):
            def log_message(self,*args): pass
            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                ready.set()
                self.connection.settimeout(3)
                try:
                    if self.connection.recv(1) == b"": closed.set()
                except ConnectionResetError: closed.set()
                except OSError: pass
        upstream=ThreadingHTTPServer(("127.0.0.1",0),Upstream)
        bridge=ThreadingHTTPServer(("127.0.0.1",0),handler({"https://example.com"},"secret"))
        threads=[threading.Thread(target=s.serve_forever,daemon=True) for s in (upstream,bridge)]
        for t in threads: t.start()
        try:
            body=json.dumps({"baseUrl":f"http://127.0.0.1:{upstream.server_port}","model":"demo:7b","messages":[{"role":"user","content":"hi"}]}).encode()
            conn=socket.create_connection(("127.0.0.1",bridge.server_port),timeout=3)
            try:
                conn.sendall((f"POST /ollama/chat HTTP/1.1\r\nHost: 127.0.0.1:8765\r\nOrigin: https://example.com\r\nAuthorization: Bearer secret\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\r\n\r\n").encode()+body)
                self.assertTrue(ready.wait(3))
                conn.shutdown(socket.SHUT_RDWR)
            finally: conn.close()
            self.assertTrue(closed.wait(3),"Upstream socket remained open after client disconnect")
        finally:
            for s in (bridge,upstream): s.shutdown();s.server_close()
            for t in threads: t.join()
    def test_bridge_auth_and_extract(self):
        server=ThreadingHTTPServer(("127.0.0.1",0),handler({"https://example.com"},"secret"))
        thread=threading.Thread(target=server.serve_forever,daemon=True); thread.start()
        try:
            def request(origin, token):
                return urlopen(Request(f"http://127.0.0.1:{server.server_port}/extract",
                    data=json.dumps({"kind":"file","name":"a.txt","data":"aGVsbG8="}).encode(),
                    headers={"Host":"127.0.0.1:8765","Origin":origin,"Authorization":"Bearer "+token,"Content-Type":"application/json"}),timeout=5)
            with self.assertRaises(HTTPError) as result: request("https://evil.example","secret")
            self.assertEqual(result.exception.code,403)
            with self.assertRaises(HTTPError) as result: request("https://example.com","bad")
            self.assertEqual(result.exception.code,403)
            with request("https://example.com","secret") as response:
                self.assertEqual(json.load(response)["text"],"hello")
                self.assertEqual(response.headers["Access-Control-Allow-Origin"],"https://example.com")
        finally:
            server.shutdown(); server.server_close(); thread.join()
if __name__ == "__main__":
    unittest.main()


