# WriteRight — Privacy & Data Handling

WriteRight is designed to check your writing while minimizing data collection and giving you full control over where your text is processed.

---

## 1. Where Your Text Goes

- **Default Mode (Public LanguageTool API):** When you type in an eligible text field, WriteRight sends up to the first `20,000` characters of that field to `https://api.languagetool.org/v2/check` over HTTPS. This is disclosed in the extension popup under **Advanced — grammar server**.
- **Private Local Mode (Self-Hosted LanguageTool):** You can switch to a local LanguageTool instance (for example `http://localhost:8010/v2` via Docker: `docker run -p 8010:8010 erikvl87/languagetool`) using the **Use local** button in the popup. In local mode, your text stays on your machine and is never sent to external servers.

---

## 2. Per-Site Opt-Out & Field Exclusions

- **Disable per website:** Open the WriteRight toolbar popup and toggle off **Check on \<site\>** to add the site's hostname to `disabledSites`. No checks or API requests run on disabled sites.
- **Global off switch:** Toggle WriteRight off globally from the popup header at any time.
- **Sensitive fields skipped automatically:** Password fields, email/login/username/OTP/captcha/phone/URL/search inputs, and code editors (`CodeMirror`, `Monaco`, `Ace`) are skipped automatically. Pages can also opt fields out with `data-writeright="off"` or `data-gramm="false"`.

---

## 3. Data Minimization & No Text Logging

- **No browsing history or analytics:** WriteRight does not collect browsing history, cookies, page URLs, telemetry, or analytics. It only reads the active tab's hostname in the popup to drive the per-site toggle.
- **No full-text logging:** WriteRight never logs user text to the console or external logging services.
- **Hashed session cache keys:** Repeated check results are cached in `chrome.storage.session` (RAM-only, cleared when the browser closes) keyed by a non-reversible 64-bit hash of the text — raw user text is never written to cache keys or synced storage.

---

## 4. Credential Storage & Security

- **Local-only credentials:** Optional LanguageTool Premium credentials (`username` and `apiKey`) are stored exclusively in `chrome.storage.local` on your device and are **never** synced to `chrome.storage.sync` cloud profiles. Any legacy credentials found in `chrome.storage.sync` are automatically migrated to `chrome.storage.local` and removed from sync.
- **No hardcoded API keys:** WriteRight contains zero hardcoded private or AI API keys.
- **URL validation:** Custom server URLs are strictly validated to allow only `http://` and `https://` schemes, and Chrome's optional host permission prompt is used before connecting to any non-default server.
