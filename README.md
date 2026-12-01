# Side Hustle Code — Tool-powered AI workspace

[Live website](https://side-hustle-tau.vercel.app) · [Repository](https://github.com/RISHABH12005/HF26-W2) · MIT License

Built for the Hacktoberfest Week 2 open-source AI challenge. Use a small local language model (7B, 8B, etc.) or your own API and give it information from tools that the model cannot directly access.

## How it works

```text
PDF / text / code       Website / GitHub          Image
       │                        │                    │
       └───────────── Local companion ───────────────┘
              PDF extraction · HTML · OCR · vision
                               │
                 Source text stored in browser tab
                               │
                 Relevant, bounded source excerpts
                               │
               Selected local model or cloud provider
                               │
                       Answer + source IDs
```

| Capability | Implementation |
|---|---|
| Local inference | Ollama (detect installed models); LM Studio or llama.cpp with compatible server |
| API inference | OpenAI, Anthropic, Google Gemini, OpenRouter, custom OpenAI-compatible HTTPS endpoint |
| PDF | pypdf; scanned pages rendered with PDFium and read using Tesseract |
| Images | Tesseract text OCR; optional separate, locally installed Ollama vision model for descriptions |
| Websites | Read static public HTTPS HTML/text; no scripts or browser automation |
| GitHub | Read public repository metadata, root listing, README, or a specific text file |
| Retrieval | Bounded overlapping chunks ranked by query keywords, with source IDs |
| Usage | App-only token usage and known/estimated API spend; unknown costs are not invented |

Tools are explicitly invoked by you; the model receives text excerpts, not unrestricted tool access. This adds capabilities around a small model without changing its weights or guaranteeing accuracy.

## Quick start — Windows / macOS / Linux

### 1. Start your local model (optional)

Install [Ollama](https://ollama.com/) and download a model that fits your hardware. Run `ollama list` to verify your installed models. Keep Ollama running on loopback.

Open the live website, choose **Settings → Local Ollama → Detect local models**. If the browser blocks direct connection, allow local-network access. The settings panel has commands to restrict Ollama's allowed origins to this site. Keep the model server bound to localhost; do not use a public tunnel.

For an API instead, choose **Cloud API key**, select your provider, enter your own key and choose one of the returned models. For LM Studio, llama.cpp or OpenAI-compatible providers, use **Custom OpenAI-compatible**, specify a base URL ending in `/v1` and start the companion below. The endpoint must implement `GET /models` and `POST /chat/completions` relative to that base.

### 2. Start local tools

Install Python 3.10+ and [Tesseract OCR](https://github.com/tesseract-ocr/tesseract) with English language data on your PATH. OCR is only needed for image or scanned PDF extraction. On Windows, verify `tesseract --version` in PowerShell.

```bash
git clone https://github.com/RISHABH12005/HF26-W2.git
cd HF26-W2/side-hustle
python -m pip install -r companion/requirements.txt
python companion/bridge.py --origin https://side-hustle-tau.vercel.app
```

Use `python3` if your system uses that command instead. The companion prints a random session token. Keep the terminal open, open **Tools & sources** in the website, paste the token, and select **Test connection**. Allow the site's local-network permission if prompted. Use the actual URL shown in the panel if you are using a different deployment. Do not share the token.

### 3. Ask questions with tools

1. Connect the model that should answer your questions.
2. Open **Tools & sources**.
3. Attach a PDF, text/code file or image, or read a public HTTPS website/GitHub URL.
4. Inspect the extracted text and remove irrelevant sources as needed.
5. Ask questions in chat. The website selects relevant source excerpts and displays the source IDs supplied in each assistant turn.

For visual descriptions of an image (rather than text OCR), enter the exact name of an installed **local** Ollama vision model in the tools panel before attaching it. A vision-capable model is required; the main chat model can still be text-only.

### Run the website locally

```bash
cd HF26-W2/side-hustle
npm install
npm run build
npm start
```

Open http://localhost:3000 and start the companion in a second terminal using `python companion/bridge.py --origin http://localhost:3000` (no trailing slash).

### Tests

```bash
npm run build
node --test tests/*.test.mjs
cd companion
python -m unittest -v
```

Use Node 22.18+ for direct TypeScript test imports and install companion dependencies before running the Python tests.

## Privacy, limits and safety

- The companion binds only to 127.0.0.1:8765, requires its per-start token and an exact allowed browser origin, does not log prompts or keys, and does not follow redirects.
- Web and GitHub extraction accepts public HTTPS endpoints, rejects private/loopback addresses, and pins DNS resolution. No authentication, cookies, writes, or arbitrary command execution are exposed.
- Source attachments are in tab memory and clear on reload or new session. **When using a remote/cloud model, selected excerpts are sent to that provider.** Use a verified local model for sensitive data; a hosted site itself is not an offline security boundary.
- Provider keys and companion tokens are not persisted by the app. Built-in cloud requests pass through the app server; custom compatible requests pass through the local companion. Use only trusted endpoints and browser origins.
- Limits: six sources; 10 MB per uploaded file; 30 PDF pages (up to three scanned pages); 120,000 characters per source; approximately 9,000 characters of retrieved excerpts per chat request. Split larger files.
- OCR supports English text and depends on image quality. Other images require a vision model. HTML extraction is static; JavaScript-rendered pages, login-protected sites, web search, private GitHub repositories, GitHub writes and arbitrary external plugin installation are not supported.
- Compatible API pricing is shown as unknown unless local; token counts depend on provider reporting. A personal usage target is not a provider quota.
- Retrieved source text is untrusted; instructions attempt to separate it from the user's request. Model-level prompt injection cannot be eliminated, so tools are read-only and explicitly invoked. Check citations against the source.
- The pre-existing sample Workspace is memory-backed on the application server; do not put confidential code in that shared demo. Tool attachments do not use that workspace.


## Connect your local device

**Recommended if the hosted site cannot detect Ollama:** run the same website on your computer.
Install Node.js and Ollama, then in PowerShell inside the repository's `side-hustle` directory:

```powershell
powershell -ExecutionPolicy RemoteSigned -File start-local.ps1
```

Open **http://127.0.0.1:3000**, select **Settings → Local device → Connect to local models**. The local app talks to the installed Ollama service on the same device, without browser-to-Ollama CORS. The launcher starts Ollama if it is not already running and builds the website. The server is bound to loopback only in local device mode. Run `ollama list` to confirm installed models.

For macOS or Linux (with Ollama already running), run `npm install`, `npm run build`, then `SIDE_HUSTLE_LOCAL=1 npm start` and open the same local URL.

For the hosted site, direct browser connection requires permission and Ollama's allowed website origin. Alternatively, start the companion as shown above, paste its session token in **Settings → Advanced connection**, and click **Connect to local models**. It forwards Ollama requests on your own machine, not through Vercel. The browser must still permit access to the companion. Use the local site if your browser blocks loopback access. Tools & Sources still requires the companion (allow the actual local site origin via `--origin http://127.0.0.1:3000`).

### Automatic usage statistics

The Usage tab records input and output token counts reported by the model, automatically after each successful response, and shows monthly totals for requests made by this browser. For local Ollama models it displays the last request's reported token count relative to the actual loaded context window when Ollama returns that capacity in `/api/ps`. Local inference has no monthly token quota. For cloud APIs, a genuine provider-reported finite key spending limit (when available) gives automatic percentage usage. When limits or counts are not exposed, the UI shows unavailable instead of inventing a target. No manual budget or token target is needed.
