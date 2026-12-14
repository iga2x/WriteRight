# Security Policy

## Supported Versions

| Version | Supported |
|---|---|
| `1.0.x` | Yes |

## Security & Privacy Guarantees

- **No developer-owned backend or embedded secrets:** WriteRight ships with zero API keys or telemetry endpoints.
- **Local credential storage disclosure:** Optional user-entered API keys are stored in browser local extension storage (`chrome.storage.local` / `browser.storage.local`) and never synced to cloud profiles, logged, or transmitted except directly to the user's selected provider endpoint over HTTPS (or `localhost` for local servers). Users should note that browser extension local storage is not a hardened OS/hardware secrets vault.
- **HTTPS enforcement & SSRF guards:** Remote endpoints must use `https://`; embedded URL credentials and link-local metadata addresses (`169.254.*`) are rejected.
- **Prompt-injection isolation:** User-selected text sent to optional AI actions is wrapped in escaped `<user_text>` data delimiters and never applied without explicit user approval.

## Reporting a Vulnerability

Please **do not** post active security vulnerabilities or exposed credentials in public issues. Report security concerns privately via GitHub Security Advisories on `https://github.com/iga2x/WriteRight/security/advisories` with reproduction steps and affected browser versions.

If you accidentally expose an API key (e.g., Groq, Gemini, OpenAI, Anthropic, OpenRouter), revoke and rotate it immediately in your provider's console.
