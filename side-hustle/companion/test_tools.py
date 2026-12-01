import base64
import io
import json
import unittest
import threading
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from http.server import ThreadingHTTPServer
from tools import extract, html_text, public_ip, fetch_bytes, github, compatible, ollama_native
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

