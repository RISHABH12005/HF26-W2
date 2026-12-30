# Render deployment checklist

1. Open https://dashboard.render.com/.
2. Select **New + → Blueprint**.
3. Connect GitHub if requested and choose `RISHABH12005/HF26-W2`.
4. Deploy the Blueprint from branch `main`.
5. No shared AI API key is needed. Each visitor connects their own provider in Settings.
6. Verify `https://YOUR-SERVICE.onrender.com/api/health` returns JSON with `ok: true`.
7. Open the root URL and connect a model in Settings before sending a prompt.

## Service details

- Runtime: Docker
- Health check: `/api/health`
- Internal port: `3000`
- Build and install steps are defined in `Dockerfile`.

## AI provider options

Open **Settings** in the app to connect local Ollama or use a direct OpenAI, Anthropic, Google Gemini, or OpenRouter API key. Keys are held in tab memory, sent to the configured endpoint with requests and cleared on lock or reload. If you explicitly enable Remember API, the last successful connection is stored inside the password-encrypted local JSON and can be restored after unlock.

For Ollama, install a model first (for example, `ollama pull qwen3:8b`) and use `http://localhost:11434` when the browser is running on the same computer. A hosted page still connects directly from the browser to the computer running Ollama, not through the hosted server. Set Ollama's `OLLAMA_ORIGINS` to the exact page origin and restart Ollama; browser/network permissions may also apply.

The monthly meter tracks usage by provider and model in that browser only. Local models use a personal token target; cloud providers use a personal USD budget. OpenRouter returns live model prices and key spending limits when available. Other prices are estimates, and unknown amounts are excluded. Provider billing, free access, credits, discounts, caching and account limits may differ.

## Before production use

Review public-service rate limiting, availability, and browser permissions before production use. The application requires a user-chosen local folder and password, and does not execute arbitrary terminal commands. Do not send secrets to public tools or expose local model/companion services.
