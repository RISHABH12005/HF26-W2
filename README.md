# My AI — Side Hustle

My AI is a personal AI workspace for the [Hacktoberfest Open-Source AI Challenge, Week 2](https://dev.to/challenges/hacktoberfest-week2-2026-10-12). It supports Ollama, LM Studio or other OpenAI-compatible local servers and user-provided AI provider connections.

## Get started

1. Open [My AI](https://side-hustle-tau.vercel.app/), or run it locally with the commands below.
2. Choose a dedicated local folder, then set a storage password.
3. In Settings, choose a local runtime or connect your own API provider and choose a model. The last successfully connected API is saved automatically inside your encrypted folder and reconnects once after unlock when API mode is active. Models can be searched and refreshed in Connection; each detected row labels reported free, paid, local or unknown pricing; the catalog cannot guarantee inference access. OpenRouter free-model limits use its [documented key response and rate-limit policy](https://openrouter.ai/docs/api_reference/limits) when available. Replace keeps the previous connection until the new one succeeds; Delete removes the saved connection.
4. Write a message or paste a public link and Send. My AI selects the relevant public-source tool automatically. **+** provides Files and Folder. The mic provides Dictate and Voice chat.

Use a browser with the directory-picker API, such as desktop Chrome, Edge or compatible Brave. A folder is required before chat; browsers without the API cannot save or open a workspace.

## Tools

- Choose or drop PDF, DOCX, PPTX, XLSX, text, caption, image or video files, or select/drop a folder. Folder attachments are bounded inventories and selected readable excerpts, not unrestricted directory indexing. XLSX reads bounded visible worksheet cell values and cached formula results, not macros or external links. Unsupported files are reported. Remove sources with their chips.
- Paste a public HTTPS URL and Send for automatic source reading; explicitly ask to search the web or Wikipedia to trigger the corresponding bounded search. Nothing is fetched while you type. Public GitHub and Wikipedia use direct public APIs.
- Connect the local companion once per unlocked session in **/tools** (Alt+6) for DuckDuckGo search, general HTTPS websites, scanned PDFs, image OCR and three sampled video frames. Captions can be attached separately. The companion does not accept private/loopback web targets or follow redirects.
- Dictate or start Voice chat from the Mic menu. **Auto** detects language through the optional, offline multilingual Whisper companion, preserves the transcript language rather than translating to English, and selects the playback voice independently. Install `faster-whisper` in the companion's Python environment and obtain a multilingual CTranslate2 Whisper model from its official distribution. Set `MYAI_WHISPER_MODEL` to the downloaded model directory before starting the companion; model loading is local-only and no model is downloaded silently. Open Tools → Local companion and enter the session token, then Tools → Speech → Auto. The short recording remains on the device; speech stops on silence or at 30 seconds. The actual accuracy depends on the installed model, microphone and mixed-language utterance.
- Fixed Hindi or English recognition remains available as a browser fallback in Tools → Speech; it is not automatic language detection. Browser support and installed local voices vary. Enable online recognition separately only if you consent to sending audio to the browser speech service. If Auto is not configured, use the fallback or OS voice typing (Windows: Win+H).
- Voice chat starts conversational speech when a model, supported microphone recognition and installed local playback voice are available. Mute, unmute, interrupt or stop using the compact voice session controls. If capture is interrupted, the paused state explains why and offers Retry. If a suitable device voice is absent, use an available language, or explicitly allow an available online voice (reply text may be sent to the browser voice service).
- Chat can render Markdown, syntax-highlighted code, downloadable snippets, scrollable tables and simple Mermaid flowcharts. Explicit Run on JavaScript snippets uses a separate sandboxed browser frame, a time-limited worker, and a network-blocking content security policy. Other languages can be downloaded and run in an appropriate isolated environment; they are not executed in the app. Unsupported diagrams remain copyable source. Current chat integrations do not generate images or videos and never automatically load model-supplied remote images.

Search queries go to the selected search service. Model providers receive prompts and relevant excerpts you send. Chats, settings, extracted sources and the last successfully connected API key are stored inside password-encrypted JSON in your chosen folder. Original files and workspace files are not encrypted by that feature. Keep your password and any important files safe.

## Run locally

Install a current Node.js LTS release, then:

```sh
cd side-hustle
npm ci
npm run build
npm start
```

Open `http://localhost:3000`. For local inference, start Ollama, LM Studio (with its local server enabled) or another OpenAI-compatible runtime on Windows, macOS or Linux. Choose the matching runtime and loopback URL in Connection. Hosted pages cannot launch local applications or shell commands; CORS and browser local-network permissions must allow the connection. Follow the in-app companion instructions for optional web and OCR tools; install Python 3.11+ and Tesseract first. Do not expose the companion or Ollama to the public internet.

## Developer checks

```sh
node --test tests/*.test.mjs
python -m unittest discover -s companion
```

See [SECURITY.md](SECURITY.md) for reporting security issues. The app does not execute arbitrary shell commands, guarantee the accuracy of model responses, or imply any specific provider or model is free.

[MIT License](LICENSE)

### Model providers and shared tools
Use the provider name or its exact API base URL. Explicit presets cover DeepSeek, Groq, Mistral, Together AI, and LM Studio, in addition to OpenAI, Anthropic, Gemini, OpenRouter, Ollama Cloud and native local Ollama. The generic compatible adapter supports `/models` and `/chat/completions`; some APIs need the local companion for browser CORS. A provider key is required for hosted APIs. No key or paid requests are created automatically. The model picker retains only verified provider metadata where available, and distinguishes native model capabilities from the app’s common text-based public-source and document-excerpt pipeline. Model catalog listing is not a successful live inference test or proof of native media generation.

For public API documentation, send an explicit request such as `Crawl API docs https://example.com/docs/` after connecting the local companion. It reads at most three same-origin linked text/HTML pages within scope, respects robots rules, omits authentication, private/signed URLs, redirects, JavaScript and external links, and provides visited source URLs. It is a bounded documentation read, not a full-site scraper. The excerpts go through the same model-independent chat pipeline.

Optional **offline playback**: install `piper-tts` in the companion environment; set `MYAI_PIPER_MODEL_HI` and/or `MYAI_PIPER_MODEL_EN` to an existing language-appropriate local `.onnx` voice file accompanied by its `.onnx.json` config. Check voice license and quality before installing. If browser playback has no matching voice, My AI can synthesize and play locally through this companion. No voice files are bundled or downloaded by the app.

**Cloud automatic speech (optional).** OpenAI, OpenRouter and Groq have documented transcription APIs. After connecting one, choose Tools → Speech → Auto (connected speech API), discover and select a dedicated speech model, then explicitly allow audio upload and potential charges for this session. Audio is sent through the app backend to the fixed official provider endpoint; it is not stored by the app. The API may charge separately from text chat and may apply its own retention policy. Other chat providers use the same local/browser speech tools; no automatic paid or cloud fallback is used.

Alternatively, start the companion with `python companion/bridge.py --origin https://YOUR-APP-ORIGIN --whisper-model /path/to/whisper-small --piper-hi /path/to/hindi.onnx`. Use a multilingual `small` model for improved Hindi accuracy compared with `base`, at a higher compute cost. A configured NVIDIA/CUDA device may use `--whisper-device cuda` (requires matching CUDA/cuDNN dependencies); CPU is the default. Audio accuracy, latency and mixed-language spelling vary with the model and recording, and local conversation uses bounded turns rather than unrestricted real-time audio streaming.

**Real streaming:** the built-in hosted text adapters, direct Ollama/API-compatible endpoints, local device and updated companion can forward actual response chunks while the model is generating. Providers that respond with a complete JSON response instead still show the completed message; no simulated token animation or automatic billable retry. Interrupted/incomplete responses are not persisted as successful answers. Model availability, network speed and streaming support vary. Turn off Tools → Model response → Live streaming for an incompatible API. Update your local companion to the latest version for this feature.
