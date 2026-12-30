# My AI — Side Hustle

My AI is a personal AI workspace for the [Hacktoberfest Open-Source AI Challenge, Week 2](https://dev.to/challenges/hacktoberfest-week2-2026-10-12). It supports local Ollama and user-provided AI provider connections.

## Get started

1. Open [My AI](https://side-hustle-tau.vercel.app/), or run it locally with the commands below.
2. Choose a dedicated local folder, then set a storage password.
3. In Settings, connect Ollama or your own API provider and choose a model.
4. Send a message. Open **+** in the composer for attachments, web tools and voice options.

Use a browser with the directory-picker API, such as desktop Chrome, Edge or compatible Brave. A folder is required before chat; browsers without the API cannot save or open a workspace.

## Tools

- Attach PDF, DOCX, PPTX, text or caption files. Text extraction does not interpret diagrams or images.
- Use Wikipedia search or paste an explicit public GitHub link with **Read pasted link** selected.
- Use the local companion for DuckDuckGo search, general HTTPS websites, scanned PDFs, image OCR and three sampled video frames. Captions can be attached separately.
- Dictate with the mic; the voice menu also offers local speech playback and conversation with a connected model when supported by your device.

Search queries go to the selected search service. Model providers receive prompts and relevant excerpts you send. Chats, settings, extracted sources and optionally remembered API keys are stored inside password-encrypted JSON in your chosen folder. Original files and workspace files are not encrypted by that feature. Keep your password and any important files safe.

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
