# WriteRight — Installation & Self-Hosting Guide

## 1. Install in Google Chrome (Developer Mode)

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked**.
4. Select either:
   - The production folder: `dist/writeright-1.0.0`, or
   - The development folder: `writeright`.
5. The WriteRight welcome demo page opens automatically. Click into any text box to test.

## 2. Production Package (Chrome Web Store Upload)

- The clean production package is located at `dist/writeright-1.0.0.zip` (built from `dist/writeright-1.0.0/`).
- It contains only runtime extension files (`manifest.json`, scripts, popup, demo page, and icons) with all test, backup, and documentation files excluded.

## 3. Optional: Self-Host Local LanguageTool (Private & Unlimited)

1. Run LanguageTool locally via Docker:
   ```bash
   docker run -d -p 8010:8010 erikvl87/languagetool
   ```
2. Open the WriteRight popup → **Advanced — grammar server**.
3. Click **Use local** (sets `http://localhost:8010/v2`) and click **Save**.
4. Approve Chrome's permission prompt for `http://localhost:8010`.

## 4. Optional: Local AI Assistant (Ollama or LM Studio)

1. Start Ollama (`ollama pull llama3.2`) or LM Studio (`http://localhost:1234`).
2. Open the WriteRight popup → **Optional AI assistant**.
3. Toggle **Enable AI rewriting**, choose **Local Ollama** or **OpenAI-compatible**, and click **Save AI settings**.
4. Approve Chrome's host permission prompt for the local endpoint.
