# Installing WriteRight on Google Chrome

> **Distribution Status:** Not yet published on the Chrome Web Store. Install locally via Developer Mode using the Chrome package.

1. **Obtain the package:** Extract `dist/packages/writeright-1.0.0-chrome.zip` (or use `dist/chrome/` directly) to a permanent folder.
2. **Open Extensions:** Navigate to `chrome://extensions`.
3. **Enable Developer Mode:** Toggle **Developer mode** ON in the top-right corner.
4. **Load unpacked:** Click **Load unpacked** and select the extracted folder containing `manifest.json`.
5. **Pin to toolbar:** Click the Extensions puzzle icon and pin **WriteRight**.
6. **Complete Setup Wizard:** `setup.html` opens automatically — choose **Built-in WriteRight Grammar** (offline, no API key or Docker required) and click **Finish**.
7. **Optional AI / External Servers:** Open the popup → **Optional AI assistant** or **Grammar checking** → enter your own endpoint/API key → click **Save** (Chrome will ask for host permission for that origin) → click **Test Connection**.
8. **Troubleshooting:** Reload open tabs after installing so content scripts attach; check the popup's **Page status** for unsupported editors (such as Google Docs or `chrome://` pages).
