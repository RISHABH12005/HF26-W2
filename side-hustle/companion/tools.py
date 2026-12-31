"""Bounded, read-only extractors. No model-generated tool calls or shell commands."""
import base64
import http.client
import io
import ipaddress
import json
import re
import socket
import ssl
import subprocess
import threading
import time
from html.parser import HTMLParser
from urllib.parse import urlsplit, urljoin, quote, urlencode
from urllib.robotparser import RobotFileParser

MAX_TEXT = 120_000
MAX_DOWNLOAD = 2_000_000
MAX_FILE = 10_000_000

def public_ip(address):
    ip = ipaddress.ip_address(address)
    return ip.is_global and not (ip.is_multicast or ip.is_reserved or ip.is_loopback or ip.is_link_local)

def fetch_bytes(url, *, headers=None, method="GET", payload=None, local=False, limit=MAX_DOWNLOAD, timeout=15, cancelled=None, stream_handler=None):
    """Resolve once and pin the connection; never follow redirects or send cookies."""
    u = urlsplit(url)
    if u.scheme not in (("http", "https") if local else ("https",)) or not u.hostname or u.username or u.password or u.fragment:
        raise ValueError("Use an HTTPS URL without credentials or fragments.")
    port = u.port or (443 if u.scheme == "https" else 80)
    if not local and port != 443:
        raise ValueError("Public sources must use HTTPS port 443.")
    addresses = socket.getaddrinfo(u.hostname, port, type=socket.SOCK_STREAM)
    if not addresses:
        raise ValueError("Host could not be resolved.")
    if not all(ipaddress.ip_address(a[4][0]).is_loopback if local else public_ip(a[4][0]) for a in addresses):
        raise ValueError("Address is not permitted.")
    ip = addresses[0][4][0]
    class PinnedHTTP(http.client.HTTPConnection):
        def connect(self):
            self.sock = socket.create_connection((ip, port), timeout)
    class PinnedHTTPS(http.client.HTTPSConnection):
        def connect(self):
            self.sock = self._context.wrap_socket(socket.create_connection((ip, port), timeout), server_hostname=u.hostname)
    cls = PinnedHTTPS if u.scheme == "https" else PinnedHTTP
    conn = cls(u.hostname, port, timeout=timeout)
    finished = threading.Event()
    watcher = None
    try:
        if cancelled is not None:
            if cancelled.is_set():
                raise ConnectionAbortedError("Request interrupted")
            # Connect first and capture the upstream socket, even if HTTPConnection
            # detaches it while reading a response with Connection: close.
            conn.connect()
            upstream = conn.sock
            def watch_cancel():
                while not finished.wait(0.05):
                    if cancelled.is_set():
                        try:
                            upstream.shutdown(socket.SHUT_RDWR)
                        except OSError:
                            pass
                        return
            watcher = threading.Thread(target=watch_cancel, daemon=True)
            watcher.start()
        conn.request(method, (u.path or "/") + ("?" + u.query if u.query else ""), body=payload,
                     headers={"User-Agent": "SideHustle-LocalTools/1.0", "Accept-Encoding": "identity", **(headers or {})})
        response = conn.getresponse()
        if not 200 <= response.status < 300:
            raise ValueError(f"Remote server returned HTTP {response.status}; redirects are not followed.")
        content_type = response.getheader("Content-Type", "")
        if stream_handler and ("event-stream" in content_type or "ndjson" in content_type):
            return stream_handler(response), content_type
        raw = response.read(limit + 1)
        if len(raw) > limit:
            raise ValueError("Remote response exceeds the size limit.")
        return raw, response.getheader("Content-Type", "")
    finally:
        finished.set()
        conn.close()
        if watcher is not None: watcher.join(0.2)

class TextHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip = 0
        self.parts = []
    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript", "template", "svg", "head"}:
            self.skip += 1
        elif not self.skip and tag in {"p", "div", "br", "li", "article", "section", "h1", "h2", "h3", "pre", "tr"}:
            self.parts.append("\n")
    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript", "template", "svg", "head"}:
            self.skip = max(0, self.skip - 1)
        elif not self.skip and tag in {"p", "div", "li", "article", "section", "pre", "tr"}:
            self.parts.append("\n")
    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)

def html_text(raw):
    parser = TextHTML()
    parser.feed(raw)
    return "\n".join(line.strip() for line in re.sub(r"[^\S\n]+", " ", "".join(parser.parts)).splitlines() if line.strip())

def website(url):
    raw, content_type = fetch_bytes(url)
    if "html" in content_type:
        return html_text(raw.decode("utf-8", errors="replace"))
    if content_type.startswith("text/") or "json" in content_type:
        return raw.decode("utf-8", errors="replace")
    raise ValueError("This URL is not an HTML or text page. Download PDF/images and attach them instead.")

class DocLinks(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
    def handle_starttag(self, tag, attrs):
        if tag == "a" and len(self.links) < 100:
            attributes = dict(attrs)
            if "nofollow" not in (attributes.get("rel") or "").lower().split() and attributes.get("href"):
                self.links.append(attributes["href"][:2048])


def crawl_docs(start):
    """Explicit, bounded same-origin public documentation crawl (max 3 pages).
    No cookies, credentials, redirect following, Javascript, external hosts or queries.
    A missing robots.txt (404) permits public reads; other failures stop the crawl.
    """
    site = urlsplit(start)
    if site.scheme != "https" or not site.hostname or site.port or site.username or site.password or site.query or site.fragment:
        raise ValueError("Crawl a public HTTPS documentation URL without a query or credentials.")
    origin = f"https://{site.hostname}"
    robots = RobotFileParser()
    try:
        raw, _ = fetch_bytes(origin + "/robots.txt", limit=256_000, timeout=8)
        robots.parse(raw.decode("utf-8", errors="replace").splitlines())
    except ValueError as exc:
        if "HTTP 404;" not in str(exc):
            raise ValueError("Could not verify the site's crawl rules; use a single public page instead.") from None
        robots.parse([])
    if not robots.can_fetch("SideHustle-LocalTools", start):
        raise ValueError("The site's crawl rules disallow that page.")
    rate = robots.request_rate("SideHustle-LocalTools")
    rate_wait = rate.seconds / rate.requests if rate and rate.requests > 0 else 0
    wait = max(0.5, robots.crawl_delay("SideHustle-LocalTools") or 0, rate_wait)
    max_pages = 3 if wait <= 3 else 1
    path = site.path.rstrip("/")
    scope = path.rsplit("/", 1)[0] + "/" if "/" in path[1:] else (path + "/" if path else "/")
    visited = set()
    pending = [start]
    texts = []
    for _ in range(max_pages):
        if not pending:
            break
        current = pending.pop(0)
        if visited:
            time.sleep(wait)
        visited.add(current)
        try:
            raw, content = fetch_bytes(current, limit=1_000_000, timeout=12)
            if "html" not in content and not content.startswith("text/"):
                if not texts: raise ValueError("Not a readable documentation page.")
                continue
            markup = raw.decode("utf-8", errors="replace")
            text = html_text(markup) if "html" in content else markup
            texts.append(current + "\n" + text[:38_000])
            if "html" in content and len(texts) < max_pages:
                parser = DocLinks(); parser.feed(markup)
                for href in parser.links:
                    u = urlsplit(urljoin(current, href))
                    if u.scheme != "https" or u.hostname != site.hostname or u.username or u.password or u.port or u.query or not u.path.startswith(scope):
                        continue
                    if re.search(r"(?:^|/)(?:login|logout|signup|auth|account|admin|download|checkout)(?:/|$)",u.path,re.I):
                        continue
                    if re.search(r"\.(?:png|jpg|gif|svg|js|css|zip|pdf|mp4|exe|woff2?)$",u.path,re.I):
                        continue
                    candidate = u._replace(fragment="").geturl()
                    if len(candidate) <= 2048 and candidate not in visited and candidate not in pending and robots.can_fetch("SideHustle-LocalTools",candidate):
                        pending.append(candidate)
                    if len(pending) >= 20:
                        break
        except (ValueError, OSError):
            if not texts:
                raise
    if not texts:
        raise ValueError("No readable documentation pages.")
    return "Bounded documentation crawl; read " + str(len(texts)) + " page(s), not the complete site.\n\n" + "\n\n".join(texts)


def github(url):
    u = urlsplit(url)
    parts = u.path.strip("/").split("/")
    if u.scheme != "https" or u.netloc != "github.com" or len(parts) < 2 or not all(re.fullmatch(r"[A-Za-z0-9_.-]+", part) and part not in (".", "..") for part in parts[:2]):
        raise ValueError("Enter a public https://github.com/owner/repository URL.")
    base = "https://api.github.com/repos/" + "/".join(parts[:2])
    def api(path):
        return json.loads(fetch_bytes(base + path, headers={"Accept": "application/vnd.github+json"})[0])
    if len(parts) > 2:
        if len(parts) < 5 or parts[2] != "blob":
            raise ValueError("Use a repository root or a file URL with a simple branch name.")
        path = "/".join(quote(part, safe="") for part in parts[4:])
        entry = api("/contents/" + path + "?" + urlencode({"ref": parts[3]}))
        if entry.get("encoding") != "base64" or entry.get("type") != "file":
            raise ValueError("Only small public text files are supported.")
        return base64.b64decode(entry["content"]).decode("utf-8")
    repo = api("")
    listing = api("/contents")
    text = f'{repo["full_name"]}\n{repo.get("description") or ""}\nDefault branch: {repo.get("default_branch")}\nRoot entries:\n'
    text += "\n".join(f'{entry["type"]}: {entry["path"]}' for entry in listing[:200])
    try:
        readme = api("/readme")
        text += "\n\nREADME:\n" + base64.b64decode(readme["content"]).decode("utf-8")
    except (ValueError, KeyError):
        text += "\n\nREADME unavailable."
    return text

def ocr(image):
    from PIL import Image
    image.thumbnail((2400, 2400))
    data = io.BytesIO()
    image.convert("RGB").save(data, format="PNG")
    try:
        result = subprocess.run(["tesseract", "stdin", "stdout", "-l", "eng"], input=data.getvalue(),
                                capture_output=True, timeout=25, check=True)
    except FileNotFoundError:
        raise ValueError("Install Tesseract OCR and put it on PATH.") from None
    except (subprocess.SubprocessError, OSError):
        raise ValueError("OCR failed or timed out. Check English language data and image quality.") from None
    return result.stdout.decode("utf-8", errors="replace")

RASTER_FORMATS = {"png": "PNG", "jpg": "JPEG", "jpeg": "JPEG", "webp": "WEBP", "bmp": "BMP", "tif": "TIFF", "tiff": "TIFF"}


def raster_image(name, raw):
    """Decode only explicitly supported raster types and normalize to RGB."""
    from PIL import Image, UnidentifiedImageError
    extension = name.lower().rsplit(".", 1)[-1]
    if extension not in RASTER_FORMATS:
        raise ValueError("Choose a supported raster image.")
    Image.MAX_IMAGE_PIXELS = 20_000_000
    try:
        with Image.open(io.BytesIO(raw), formats=[RASTER_FORMATS[extension]]) as image:
            if image.width * image.height > 20_000_000:
                raise ValueError("Image is too large.")
            return image.convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Invalid image format, content or dimensions.") from exc


def document(name, raw):
    if len(raw) > MAX_FILE:
        raise ValueError("Files must be at most 10 MB.")
    extension = name.lower().rsplit(".", 1)[-1]
    if extension in RASTER_FORMATS:
        with raster_image(name, raw) as image:
            return ocr(image)
    if extension == "docx":
        # Read body text only. Do not resolve links, extract archives or run macros.
        from zipfile import ZipFile, BadZipFile
        from xml.etree import ElementTree
        try:
            with ZipFile(io.BytesIO(raw)) as package:
                body = package.getinfo("word/document.xml")
                if body.file_size > 4_000_000:
                    raise ValueError("Word document text is too large.")
                xml = package.read(body).decode("utf-8-sig")
            if "<!DOCTYPE" in xml or "<!ENTITY" in xml or "\0" in xml:
                raise ValueError("Unsupported Word XML.")
            root = ElementTree.fromstring(xml)
            return "\n".join("".join(t.text or "" for t in para.iterfind(".//{*}t"))
                             for para in root.iterfind(".//{*}p"))
        except (BadZipFile, KeyError, RuntimeError, ElementTree.ParseError, UnicodeError):
            raise ValueError("Choose a valid, unencrypted DOCX file.") from None
    if extension == "pdf":
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(raw))
        if reader.is_encrypted:
            raise ValueError("Encrypted PDF: unlock it locally first.")
        if len(reader.pages) > 30:
            raise ValueError("Split PDFs into sections of at most 30 pages.")
        result, scanned = [], []
        for index, page in enumerate(reader.pages):
            text = page.extract_text() or ""
            if not text.strip():
                scanned.append(index)
            result.append(text)
        if scanned:
            if len(scanned) > 3:
                raise ValueError("Split scanned PDFs into sections of at most 3 scanned pages.")
            import pypdfium2 as pdfium
            pdf = pdfium.PdfDocument(raw)
            try:
                for i in scanned:
                    page = pdf[i]
                    width, height = page.get_size()
                    if width <= 0 or height <= 0:
                        raise ValueError("Invalid PDF page dimensions.")
                    bitmap = page.render(scale=min(2, 2400/max(width, height)))
                    try:
                        result[i] = ocr(bitmap.to_pil())
                    finally:
                        bitmap.close()
                        page.close()
            finally:
                pdf.close()
        return "\n\n".join(f"[Page {i+1}]\n{text}" for i,text in enumerate(result))
    if extension in {"txt","md","csv","json","xml","yaml","yml","log","py","js","ts","tsx","html","css","java","c","cpp","rs","go","sql"}:
        return raw.decode("utf-8")
    raise ValueError("Unsupported file type. Use PDF, images, or UTF-8 text/source files.")

def vision_image(name, raw, model):
    """Optional second, local vision model describes images for text-only models."""
    if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9._:/-]{1,150}", model):
        raise ValueError("Enter the exact installed Ollama vision model name.")
    tags, _ = fetch_bytes("http://127.0.0.1:11434/api/tags", local=True)
    installed = json.loads(tags).get("models", [])
    match = next((entry for entry in installed if entry.get("name") == model or entry.get("model") == model), None)
    if not match or match.get("remote_host") or match.get("remote_model") or re.search(r"(?:^|[-:])cloud(?:$|[-:])", model, re.I):
        raise ValueError("Choose a locally installed vision model, not an Ollama Cloud model.")
    metadata, _ = fetch_bytes("http://127.0.0.1:11434/api/show", local=True, method="POST",
        headers={"Content-Type": "application/json"}, payload=json.dumps({"model": model}).encode())
    if "vision" not in json.loads(metadata).get("capabilities", []):
        raise ValueError("This model does not report vision support. Choose a vision model or leave blank for OCR.")
    with raster_image(name, raw) as image:
        image.thumbnail((1600, 1600))
        buf = io.BytesIO()
        image.convert("RGB").save(buf, format="JPEG", quality=85)
    body = {"model": model, "stream": False, "messages": [{"role": "user",
        "content": "Describe the visible objects, layout, and any readable text. Distinguish observations from guesses.",
        "images": [base64.b64encode(buf.getvalue()).decode()]}]}
    raw_response, _ = fetch_bytes("http://127.0.0.1:11434/api/chat", local=True, method="POST",
        headers={"Content-Type": "application/json"}, payload=json.dumps(body).encode(), timeout=120)
    description = json.loads(raw_response)["message"]["content"].strip()
    if not description:
        raise ValueError("The local vision model returned no description.")
    return description

def extract(data):
    kind = data.get("kind")
    if kind == "file":
        name = str(data.get("name", ""))[:200]
        encoded = data.get("data", "")
        if not isinstance(encoded, str) or len(encoded) > (MAX_FILE * 4 // 3 + 4):
            raise ValueError("Files must be at most 10 MB.")
        raw = base64.b64decode(encoded, validate=True)
        vision = data.get("visionModel")
        if vision and name.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".tif")):
            if len(raw) > MAX_FILE:
                raise ValueError("Files must be at most 10 MB.")
            text = "[Local vision description; verify against original image]\n" + vision_image(name, raw, vision)
        else:
            text = document(name, raw)
        label = name
    elif kind in {"website", "github", "crawl"}:
        label = data.get("url")
        if not isinstance(label, str) or len(label) > 2048:
            raise ValueError("Invalid source URL.")
        if kind == "crawl":
            text = crawl_docs(label)
            label = "Crawl: " + label
            kind = "website"
            return {"label": label, "text": text[:MAX_TEXT], "truncated": True, "kind": kind}
        text = website(label) if kind == "website" else github(label)
    else:
        raise ValueError("Unknown extraction tool.")
    text = text.strip()
    if not text:
        raise ValueError("No readable text found. OCR cannot interpret non-text images.")
    return {"label": label, "text": text[:MAX_TEXT], "truncated": len(text) > MAX_TEXT, "kind": kind}

def read_model_stream(response, native, on_delta, cancelled=None):
    """Bounded actual upstream streaming; retain only visible answer text."""
    answer, fields, usage, last, done, total = [], [], {}, {}, False, 0
    def consume(raw):
        nonlocal usage, last, done
        if raw == "[DONE]":
            done = True
            return
        item = json.loads(raw)
        if item.get("error"):
            raise ValueError("Model stream returned an error.")
        if native:
            text = item.get("message", {}).get("content")
            last = item
            done = done or item.get("done") is True
        else:
            choice = (item.get("choices") or [{}])[0]
            text = choice.get("delta", {}).get("content")
            usage = item.get("usage") or usage
            done = done or bool(choice.get("finish_reason"))
        if isinstance(text, str) and text:
            answer.append(text)
            on_delta(text)
    while True:
        if cancelled is not None and cancelled.is_set():
            raise ConnectionAbortedError("Request interrupted")
        line = response.readline(MAX_DOWNLOAD + 1)
        if not line:
            break
        total += len(line)
        if total > MAX_DOWNLOAD:
            raise ValueError("Model response exceeds size limit.")
        value = line.decode("utf-8").rstrip("\r\n")
        if native:
            if value.strip(): consume(value)
            if done: break
        elif value.startswith("data:"):
            fields.append(value[5:].lstrip(" "))
        elif not value and fields:
            packet = "\n".join(fields)
            consume(packet); fields.clear()
            if packet == "[DONE]": break
    if fields: consume("\n".join(fields))
    if not done: raise ValueError("Model stream ended before completion.")
    text = "".join(answer)
    return {**last, "message":{"content":text}} if native else {"choices":[{"message":{"content":text}}],"usage":usage}

def compatible(data, action, cancelled=None, on_delta=None):
    """BYO OpenAI-compatible endpoint; never persist endpoint keys or data."""
    base = str(data.get("baseUrl", "")).rstrip("/")
    u = urlsplit(base)
    local = u.hostname in {"localhost", "127.0.0.1", "::1"}
    if not u.hostname or u.query or u.fragment or u.username or u.password or any(c.isspace() or c == "\\" for c in base) or u.scheme not in (("http", "https") if local else ("https",)):
        raise ValueError("Enter an OpenAI-compatible API base URL (HTTPS or HTTP on localhost), without credentials or query parameters.")
    key = data.get("apiKey", "")
    if not isinstance(key, str) or len(key) > 4096 or "\r" in key or "\n" in key:
        raise ValueError("Invalid API key.")
    headers = {"Content-Type": "application/json", **({"Authorization": "Bearer " + key} if key else {})}
    if action == "models":
        raw, _ = fetch_bytes(base + "/models", headers=headers, local=local)
        models = json.loads(raw).get("data", [])
        return {"models": [{"id": m["id"], "label": m["id"], "price": None, "billing": "local" if local else "unknown"} for m in models if isinstance(m, dict) and isinstance(m.get("id"), str)][:1000]}
    model, messages = data.get("model"), data.get("messages")
    if not isinstance(model, str) or not model or len(model) > 200 or not isinstance(messages, list) or len(messages) > 26:
        raise ValueError("Invalid chat request.")
    if any(not isinstance(m, dict) or m.get("role") not in {"system","user","assistant"} or not isinstance(m.get("content"), str) or len(m["content"]) > 40000 for m in messages):
        raise ValueError("Invalid chat messages.")
    streaming = data.get("stream") is True and on_delta is not None
    stream_args = {"stream_handler":lambda response: read_model_stream(response, False, on_delta, cancelled)} if streaming else {}
    raw, _ = fetch_bytes(base + "/chat/completions", headers=headers, method="POST", local=local, timeout=120, cancelled=cancelled,
                         payload=json.dumps({"model": model, "messages": messages, "stream": streaming}).encode(), **stream_args)
    result = raw if isinstance(raw, dict) else json.loads(raw)
    return {"answer": result["choices"][0]["message"]["content"], "model": model, "usage": {
        "inputTokens": result.get("usage", {}).get("prompt_tokens"), "outputTokens": result.get("usage", {}).get("completion_tokens"),
        "costUsd": 0 if local else None}}


def ollama_native(data, action, cancelled=None, on_delta=None):
    """Only fixed Ollama routes on the user's loopback device; no arbitrary proxy."""
    base = str(data.get("baseUrl", "http://127.0.0.1:11434")).rstrip("/")
    u = urlsplit(base)
    if u.scheme not in {"http", "https"} or u.hostname not in {"localhost", "127.0.0.1", "::1"} or u.path or u.query or u.fragment or u.username or u.password:
        raise ValueError("Use a loopback Ollama address without credentials or paths.")
    # Avoid localhost resolving to IPv6 first when Ollama is bound to IPv4.
    if u.hostname == "localhost":
        base = f"{u.scheme}://127.0.0.1:{u.port or (443 if u.scheme == 'https' else 80)}"
    def get(route):
        return json.loads(fetch_bytes(base + route, local=True, timeout=5)[0])
    if action == "models":
        result = get("/api/tags")
        if not isinstance(result.get("models"), list):
            raise ValueError("Invalid Ollama model list.")
        return result
    model, messages = data.get("model"), data.get("messages")
    if action == "stop":
        if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9._:/-]{1,200}", model):
            raise ValueError("Invalid model selection.")
        raw, _ = fetch_bytes(base + "/api/generate", local=True, method="POST", timeout=15,
            headers={"Content-Type": "application/json"}, payload=json.dumps({"model":model,"keep_alive":0,"stream":False}).encode())
        result = json.loads(raw)
        if not result.get("done") or result.get("done_reason") != "unload":
            raise ValueError("Ollama did not confirm model unload.")
        return {"done":True}
    if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9._:/-]{1,200}", model) or not isinstance(messages, list) or len(messages) > 26:
        raise ValueError("Invalid Ollama chat request.")
    if any(not isinstance(m, dict) or m.get("role") not in {"system", "user", "assistant"} or not isinstance(m.get("content"), str) or len(m["content"]) > 40000 for m in messages):
        raise ValueError("Invalid chat messages.")
    streaming = data.get("stream") is True and on_delta is not None
    stream_args = {"stream_handler":lambda response: read_model_stream(response, True, on_delta, cancelled)} if streaming else {}
    raw, _ = fetch_bytes(base + "/api/chat", local=True, method="POST", timeout=240, cancelled=cancelled,
        headers={"Content-Type": "application/json"}, payload=json.dumps({"model": model, "messages": messages, "stream": streaming}).encode(), **stream_args)
    if cancelled is not None and cancelled.is_set(): raise ConnectionAbortedError("Request interrupted")
    result = raw if isinstance(raw, dict) else json.loads(raw)
    # This is the loaded model's actual runtime context, not an assumed model limit.
    try:
        normalize = lambda name: name if ":" in name.rsplit("/", 1)[-1] else name + ":latest"
        running = next((item for item in get("/api/ps").get("models", [])
            if normalize(str(item.get("name") or item.get("model") or "")) == normalize(model)), None)
        context = running.get("context_length") if running else None
        result["context_length"] = context if type(context) is int and context > 0 else None
    except (OSError, ValueError, TypeError, KeyError):
        result["context_length"] = None
    return result

