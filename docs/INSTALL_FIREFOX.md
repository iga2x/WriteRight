# Installing WriteRight on Mozilla Firefox

> **Distribution Status:** Not yet published on Mozilla Add-ons (AMO). Requires **Firefox 115.0 or newer**. Install locally as a Temporary Add-on using the Firefox MV3 build (`background.scripts` event page).

1. **Obtain the package:** Extract `dist/packages/writeright-1.0.0-firefox.zip` (or use `dist/firefox/`).
2. **Open Debugging Page:** Navigate to `about:debugging#/runtime/this-firefox`.
3. **Load Temporary Add-on:** Click **Load Temporary Add-on…** and select `manifest.json` inside the `dist/firefox/` folder.
4. **Note on Temporary Add-ons:** Firefox removes temporary add-ons when you close the browser. Permanent installation requires signing via Mozilla Add-ons (AMO).
5. **Complete Setup Wizard:** Choose **Built-in WriteRight Grammar** for offline spelling & grammar checking.
6. **Website Permissions:** In Firefox MV3, grant site access via the Extensions toolbar button if prompted. Optional LanguageTool or AI endpoints prompt for origin permissions when you click **Save**.
7. **Troubleshooting:** `about:*`, `moz-extension://*`, and `addons.mozilla.org` cannot be modified by extensions.
