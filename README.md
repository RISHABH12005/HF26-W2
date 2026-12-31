# My AI — Side Hustle

My AI is a personal AI workspace for the [Hacktoberfest Open-Source AI Challenge, Week 2](https://dev.to/challenges/hacktoberfest-week2-2026-10-12). It supports local Ollama and user-provided AI provider connections.

## Get started

1. Open [My AI](https://side-hustle-tau.vercel.app/), or run it locally with the commands below.
2. Choose a dedicated local folder, then set a storage password.
3. In Settings, connect Ollama or your own API provider and choose a model. The last successfully connected API is saved automatically inside your encrypted folder and reconnects once after unlock when API mode is active. Replace keeps the previous connection until the new one succeeds; Delete removes the saved connection.
4. Write a message or paste a public link and Send. My AI selects the relevant public-source tool automatically. **+** provides Files and Folder. The mic provides Dictate and Voice chat.

Use a browser with the directory-picker API, such as desktop Chrome, Edge or compatible Brave. A folder is required before chat; browsers without the API cannot save or open a workspace.

## Tools

- Choose or drop PDF, DOCX, PPTX, XLSX, text, caption, image or video files, or select/drop a folder. Folder attachments are bounded inventories and selected readable excerpts, not unrestricted directory indexing. XLSX reads bounded visible worksheet cell values and cached formula results, not macros or external links. Unsupported files are reported. Remove sources with their chips.
- Paste a public HTTPS URL and Send for automatic source reading; explicitly ask to search the web or Wikipedia to trigger the corresponding bounded search. Nothing is fetched while you type. Public GitHub and Wikipedia use direct public APIs.
- Connect the local companion once per unlocked session in **/tools** (Alt+6) for DuckDuckGo search, general HTTPS websites, scanned PDFs, image OCR and three sampled video frames. Captions can be attached separately. The companion does not accept private/loopback web targets or follow redirects.
- Dictate into the composer using supported browser speech recognition; speech language and online recognition consent are saved in the encrypted folder. Brave and other browsers may not provide the recognition service or language pack. Audio may leave the device only if online recognition is enabled. If unavailable, use your OS voice typing while focused on the composer (Windows: Win+H).
- Voice chat starts conversational speech when a model, supported microphone recognition and installed local playback voice are available. Mute, unmute, interrupt or stop using the compact voice session controls.
- Chat can display Markdown, copyable code, scrollable tables and a bounded simple Mermaid flowchart subset rendered locally. Unsupported diagrams stay copyable source. Current chat integrations do not generate images or videos and never automatically load model-supplied remote images.

Search queries go to the selected search service. Model providers receive prompts and relevant excerpts you send. Chats, settings, extracted sources and the last successfully connected API key are stored inside password-encrypted JSON in your chosen folder. Original files and workspace files are not encrypted by that feature. Keep your password and any important files safe.

## Run locally

Install a current Node.js LTS release, then:

```sh
cd side-hustle
npm ci
npm run build
npm start
```

Open `http://localhost:3000`. Install Ollama and a model if you want local inference. Follow the in-app companion instructions for optional web and OCR tools; install Python 3.11+ and Tesseract first. Do not expose the companion or Ollama to the public internet.

## Developer checks

```sh
node --test tests/*.test.mjs
python -m unittest discover -s companion
```

See [SECURITY.md](SECURITY.md) for reporting security issues. The app does not execute arbitrary shell commands, guarantee the accuracy of model responses, or imply any specific provider or model is free.

[MIT License](LICENSE)
