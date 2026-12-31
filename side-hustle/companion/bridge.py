"""Run only on the user's computer. Exact CORS origins + ephemeral bearer token."""
import argparse
import hmac
import json
import os
import secrets
import select
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from tools import extract, compatible, ollama_native
from web_search import search_web, search_wikipedia
from speech import speech_available, transcribe, playback_languages, synthesize

MAX_BODY = 14_000_000

def handler(origins, token):
    slots = threading.BoundedSemaphore(2)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass  # Never log credentials, documents or prompts.
        def reply(self, status, value):
            raw = json.dumps(value).encode()
            self.send_response(status)
            origin = self.headers.get("Origin")
            if origin in origins:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        def allowed(self):
            # Reject DNS rebinding and requests from any other website.
            return self.headers.get("Host") in {"127.0.0.1:8765", "localhost:8765"} and self.headers.get("Origin") in origins
        def do_OPTIONS(self):
            if not self.allowed():
                return self.reply(403, {"error": "Origin not allowed."})
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Vary", "Origin")
            self.end_headers()
        def do_POST(self):
            if not self.allowed() or not hmac.compare_digest(self.headers.get("Authorization",""), "Bearer "+token):
                return self.reply(403, {"error": "Companion token or browser origin rejected."})
            if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                return self.reply(415, {"error": "JSON required."})
            if self.path not in {"/health", "/extract", "/models", "/chat", "/ollama/models", "/ollama/chat", "/ollama/stop", "/transcribe", "/speak"}:
                return self.reply(404, {"error": "Unknown tool."})
            if not slots.acquire(blocking=False):
                return self.reply(429, {"error": "Companion busy. Try again shortly."})
            finished=threading.Event()
            cancelled=threading.Event()
            watcher=None
            stream_started=False
            def stream_event(value):
                nonlocal stream_started
                if cancelled.is_set(): raise ConnectionAbortedError("Request interrupted")
                if not stream_started:
                    self.send_response(200)
                    self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
                    self.send_header("Vary", "Origin")
                    self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.close_connection=True
                    stream_started=True
                self.wfile.write((json.dumps(value)+"\n").encode())
                self.wfile.flush()
            def failure(status, message):
                if stream_started: stream_event({"kind":"error","error":"Model stream could not complete."})
                else: self.reply(status, {"error":message})
            try:
                self.connection.settimeout(15)
                size = int(self.headers.get("Content-Length", "0"))
                if size < 1 or size > MAX_BODY:
                    return self.reply(413, {"error": "Request too large or empty."})
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError("JSON object required.")
                if self.path in {"/chat", "/ollama/chat"}:
                    # The browser abort closes its HTTP connection. Propagate
                    # that disconnect to the upstream model HTTP socket.
                    def watch_disconnect():
                        while not finished.is_set():
                            try:
                                readable, _, _ = select.select([self.connection], [], [], 0.1)
                                if readable and not self.connection.recv(1, socket.MSG_PEEK):
                                    cancelled.set()
                                    return
                            except OSError:
                                cancelled.set()
                                return
                    watcher=threading.Thread(target=watch_disconnect,daemon=True)
                    watcher.start()
                if self.path == "/health":
                    result = {"ok": True, "speechAuto": speech_available(), "speechPlayback": playback_languages()}
                elif self.path == "/transcribe":
                    result = transcribe(data)
                elif self.path == "/speak":
                    result = synthesize(data)
                elif self.path == "/extract":
                    if data.get("kind") == "search":
                        result = search_web(data.get("query"))
                    elif data.get("kind") == "wikipedia":
                        result = search_wikipedia(data.get("query"))
                    else:
                        result = extract(data)
                elif self.path.startswith("/ollama/"):
                    args = {"on_delta":lambda text: stream_event({"kind":"delta","text":text})} if self.path=="/ollama/chat" and data.get("stream") is True else {}
                    result = ollama_native(data, self.path.rsplit("/", 1)[-1], cancelled if watcher else None, **args)
                else:
                    args = {"on_delta":lambda text: stream_event({"kind":"delta","text":text})} if self.path=="/chat" and data.get("stream") is True else {}
                    result = compatible(data, self.path[1:], cancelled if watcher else None, **args)
                if not cancelled.is_set():
                    if stream_started: stream_event({"kind":"done","data":result})
                    else: self.reply(200, result)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                if not cancelled.is_set():
                    try: failure(502, "Model connection closed unexpectedly.")
                    except OSError: pass
            except ValueError as exc:
                if not cancelled.is_set(): failure(400, str(exc)[:250])
            except Exception:
                if not cancelled.is_set(): failure(502, "Tool failed. Check the input, dependencies, network or model endpoint.")
            finally:
                finished.set()
                if watcher: watcher.join(0.2)
                slots.release()
    return Handler

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--origin", action="append", required=True, help="Exact website origin; repeat to allow more than one.")
    parser.add_argument("--whisper-model", help="Existing local multilingual CTranslate2 Whisper model directory (optional).")
    parser.add_argument("--whisper-device", choices=["cpu", "cuda"], help="Optional inference device; CPU is default.")
    parser.add_argument("--piper-hi", help="Existing local Hindi Piper ONNX voice file (optional).")
    parser.add_argument("--piper-en", help="Existing local English Piper ONNX voice file (optional).")
    args = parser.parse_args()
    for key, value in (("MYAI_WHISPER_MODEL", args.whisper_model),("MYAI_WHISPER_DEVICE",args.whisper_device),("MYAI_PIPER_MODEL_HI",args.piper_hi),("MYAI_PIPER_MODEL_EN",args.piper_en)):
        if value:
            os.environ[key] = value
    origins = set(args.origin)
    for origin in origins:
        url = urlsplit(origin)
        if url.scheme not in {"https", "http"} or not url.hostname or url.path or url.query or url.fragment or url.username or url.password or (url.scheme == "http" and url.hostname not in {"localhost","127.0.0.1"}):
            parser.error("Use an exact HTTPS origin or HTTP localhost origin (without trailing slash).")
    token = secrets.token_urlsafe(32)
    server = ThreadingHTTPServer(("127.0.0.1", 8765), handler(origins, token))
    print("My AI local companion: http://127.0.0.1:8765", flush=True)
    print("Paste this session token into the website's Settings or Tools panel:", token, flush=True)
    print("Keep this terminal open. Ctrl+C stops the companion.", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == "__main__":
    main()


