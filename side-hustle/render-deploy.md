# Render deployment checklist

1. Open https://dashboard.render.com/.
2. Select **New + → Blueprint**.
3. Connect GitHub if requested and choose `RISHABH12005/Side-Hustle`.
4. Deploy the Blueprint from branch `feat/opencode-render` initially. Merge to `main` when ready to use the default production branch.
5. No shared AI API key is needed. Each visitor connects their own provider in Settings.
6. Verify `https://YOUR-SERVICE.onrender.com/api/health` returns JSON with `ok: true`.
7. Open the root URL and connect a model in Settings before sending a prompt.

## Service details

- Runtime: Docker
- Health check: `/api/health`
- Internal port: `3000`
- Build and install steps are defined in `Dockerfile`.

## AI provider options

Open **Settings** in the app to connect local Ollama or use a direct OpenAI, Anthropic, Google Gemini, or OpenRouter API key. Keys entered in the browser are held in tab memory, sent over HTTPS with requests, and cleared when the page is refreshed; they are not saved by this app.

For Ollama, install a model first (for example, `ollama pull qwen3:8b`) and use `http://localhost:11434` when the browser is running on the same computer. A Vercel page still connects directly from the browser to the computer running Ollama, not through the hosted server. Set Ollama's `OLLAMA_ORIGINS` to the exact page origin and restart Ollama; browser/network permissions may also apply.

The monthly meter tracks usage by provider and model in that browser only. Local models use a personal token target; cloud providers use a personal USD budget. OpenRouter returns live model prices and key spending limits when available. Other prices are estimates, and unknown amounts are excluded. Provider billing, free access, credits, discounts, caching and account limits may differ.

## Before production use

Add user authentication, session isolation, durable storage, rate limiting, audit logs, and isolated workspace sandboxes. The current implementation does not execute arbitrary terminal commands; the terminal tab is explanatory and simulated.
