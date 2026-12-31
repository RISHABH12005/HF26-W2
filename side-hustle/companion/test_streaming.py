import io
import json
import unittest
import threading
from tools import read_model_stream

class StreamTests(unittest.TestCase):
    def test_ollama_visible_text_and_usage(self):
        lines=[{'message':{'content':'नमस्ते ', 'thinking':'not shown'},'done':False},
               {'message':{'content':'friend'},'done':False},
               {'message':{'content':''},'done':True,'prompt_eval_count':7,'eval_count':3}]
        out=[]
        data=read_model_stream(io.BytesIO(('\n'.join(map(json.dumps,lines))+'\n').encode()),True,out.append)
        self.assertEqual(out,['नमस्ते ','friend'])
        self.assertEqual(data['message']['content'],'नमस्ते friend')
        self.assertEqual(data['eval_count'],3)
    def test_sse_text_usage_and_final_marker(self):
        data=b'data: {"choices":[{"delta":{"content":"hi","reasoning":"hidden"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"!"},"finish_reason":"stop"}],"usage":{"prompt_tokens":2,"completion_tokens":1}}\n\ndata: [DONE]\n\n'
        out=[]; result=read_model_stream(io.BytesIO(data),False,out.append)
        self.assertEqual(out,['hi','!']); self.assertEqual(result['choices'][0]['message']['content'],'hi!')
        self.assertEqual(result['usage']['completion_tokens'],1)
    def test_truncated_and_cancelled(self):
        with self.assertRaisesRegex(ValueError,'before completion'):
            read_model_stream(io.BytesIO(b'{"message":{"content":"partial"}}\n'),True,lambda _:None)
        cancel=threading.Event();cancel.set()
        with self.assertRaises(ConnectionAbortedError):
            read_model_stream(io.BytesIO(b''),True,lambda _:None,cancel)
    def test_real_bridge_partial_before_upstream_finishes(self):
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        from http.client import HTTPConnection
        from bridge import handler
        release=threading.Event()
        class Upstream(BaseHTTPRequestHandler):
            def log_message(self,*args): pass
            def do_POST(self):
                req=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                if not req.get('stream'): self.send_error(400); return
                self.send_response(200);self.send_header('Content-Type','application/x-ndjson');self.end_headers()
                self.wfile.write(b'{"message":{"content":"first"},"done":false}\n');self.wfile.flush()
                if release.wait(5):
                    self.wfile.write(b'{"message":{"content":" last"},"done":true,"prompt_eval_count":4,"eval_count":2}\n');self.wfile.flush()
            def do_GET(self):
                self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers()
                self.wfile.write(b'{"models":[{"name":"fixture:latest","context_length":2048}]}')
        upstream=ThreadingHTTPServer(('127.0.0.1',0),Upstream)
        bridge=ThreadingHTTPServer(('127.0.0.1',0),handler({'https://example.com'},'synthetic-token'))
        for srv in (upstream,bridge): threading.Thread(target=srv.serve_forever,daemon=True).start()
        conn=HTTPConnection('127.0.0.1',bridge.server_port,timeout=5)
        try:
            body=json.dumps({'baseUrl':f'http://127.0.0.1:{upstream.server_port}','model':'fixture','messages':[{'role':'user','content':'hi'}],'stream':True})
            conn.request('POST','/ollama/chat',body,{'Host':'127.0.0.1:8765','Origin':'https://example.com','Authorization':'Bearer synthetic-token','Content-Type':'application/json'})
            response=conn.getresponse()
            self.assertEqual(response.status,200);self.assertIn('ndjson',response.getheader('Content-Type'))
            self.assertEqual(json.loads(response.readline()),{'kind':'delta','text':'first'})
            release.set()
            self.assertEqual(json.loads(response.readline()),{'kind':'delta','text':' last'})
            final=json.loads(response.readline())
            self.assertEqual(final['kind'],'done');self.assertEqual(final['data']['message']['content'],'first last')
            self.assertEqual(final['data']['context_length'],2048)
        finally:
            release.set();conn.close()
            for srv in (bridge,upstream):srv.shutdown();srv.server_close()
