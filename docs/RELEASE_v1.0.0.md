# WriteRight v1.0.0 — Multi-Browser Release

**WriteRight** is an intelligent, privacy-focused writing assistant for **Google Chrome**, **Microsoft Edge**, **Brave**, **Opera**, **Vivaldi**, and **Mozilla Firefox (115+)**. Check spelling and grammar, improve clarity, manage a meaning-aware Personal Dictionary, and optionally rewrite selected text with local or cloud AI — working **100% offline out of the box** with zero accounts, zero mandatory API keys, and zero Docker setup.

---

## Major Features

- **Offline Built-in Spelling & Grammar (Default):** Compact SymSpell English spell-checker (~23,000+ inflected word forms) + deterministic contextual grammar engine. Zero writing text leaves your device by default.
- **Universal Editor Detection:** Supports `<textarea>`, text/search `<input>`, `contenteditable`, ARIA `role="textbox"`, rich-text frameworks (Lexical, Slate, ProseMirror/TipTap, Quill, CKEditor, TinyMCE, Draft.js), open Shadow DOM, and accessible same-origin iframes — skipping passwords, OTP/payment inputs, navigation search bars, and code editors.
- **Verified Corrections & 30-Step Undo:** Strikethrough diffs, clickable alternatives for ambiguous spellings, single-pass `Accept all` with post-edit text verification and automatic rollback on mismatch, and reliable `Undo`.
- **Smart Personal Dictionary with 3-Level Auto-Fill:** Sequential Quick Add + on-demand Detailed Editor (meanings, formality, usage contexts, examples, formal-context Delivery reminders, JSON Import/Export) and 3-level Auto-fill (offline built-in lexicon with multi-meaning sense picker, optional `dictionaryapi.dev` word lookup, and optional AI enrichment).
- **Optional LanguageTool & AI Writing Assistant (Opt-In, Off by Default):** Connect a self-hosted Local LanguageTool server (`http://localhost:8010/v2`), LanguageTool Cloud (with explicit consent), local LLMs (**Ollama**, **LM Studio**), or your own cloud API key (**GroqCloud**, **Google Gemini**, **OpenRouter**, **Cohere**, **SambaNova**, **NVIDIA NIM**, **Anthropic**, or **Custom OpenAI-compatible**). AI runs only on explicitly selected text and always previews before applying.

---

## Downloadable Browser Packages & SHA-256 Checksums

Each ZIP archive has `manifest.json` directly at its root:

| Browser | Package Filename | Size (bytes) | SHA-256 Checksum |
|---|---|---:|---|
| Google Chrome | `writeright-1.0.0-chrome.zip` | 134,670 | `2c6a7b301b71211462253de1e5a009c7aebf4c50b77a152158c4ff986f23b8fb` |
| Microsoft Edge | `writeright-1.0.0-edge.zip` | 134,670 | `2c6a7b301b71211462253de1e5a009c7aebf4c50b77a152158c4ff986f23b8fb` |
| Mozilla Firefox (115+) | `writeright-1.0.0-firefox.zip` | 134,754 | `a61598c38d9eb7db3a65d90cd7c98886561d876fc9b116b98e55e216098a4097` |
| Brave | `writeright-1.0.0-brave.zip` | 134,670 | `2c6a7b301b71211462253de1e5a009c7aebf4c50b77a152158c4ff986f23b8fb` |
| Opera | `writeright-1.0.0-opera.zip` | 134,670 | `2c6a7b301b71211462253de1e5a009c7aebf4c50b77a152158c4ff986f23b8fb` |
| Vivaldi | `writeright-1.0.0-vivaldi.zip` | 134,670 | `2c6a7b301b71211462253de1e5a009c7aebf4c50b77a152158c4ff986f23b8fb` |

*(Safari is conversion-guide-only because building/signing requires macOS + Xcode; see `docs/SAFARI_INSTALLATION.md`.)*

---

## Installation Instructions (Local Release Packages)

> Because WriteRight is not yet published in official browser extension stores, installing from these GitHub Release ZIPs uses Developer Mode / Temporary Add-on loading:

- **Chrome / Edge / Brave / Opera / Vivaldi:**
  1. Extract `writeright-1.0.0-<browser>.zip` to a permanent folder.
  2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, `opera://extensions`, `vivaldi://extensions`).
  3. Enable **Developer mode**, click **Load unpacked**, and select the extracted folder containing `manifest.json`.
  4. In the First-Run Setup Wizard, choose **Built-in WriteRight Grammar** and click **Finish**.
- **Mozilla Firefox (115.0+):**
  1. Extract `writeright-1.0.0-firefox.zip`.
  2. Open `about:debugging#/runtime/this-firefox` → click **Load Temporary Add-on…** → select `manifest.json`.

---

## Verification & Compatibility Status

- **Automated Node.js Test Suite:** **156 / 156 tests passed** (`0` failed); **21 / 21** production JS files passed `node --check`; all 6 browser manifests and ZIP archives passed extraction and SHA-256 parity checks.
- **Real Browser Manual Verification (Tracked Separately from Automated Tests):**

| Browser | Build Status | Real Browser Verification |
|---|---|---|
| Google Chrome | Built & validated | Pending final `v1.0.0` checklist sign-off |
| Microsoft Edge | Built & validated | Pending |
| Mozilla Firefox | Built & validated (MV3 `background.scripts`, Gecko ≥ 115) | Pending |
| Brave | Built & validated | Pending |
| Opera | Built & validated | Not Installed on release test machine |
| Vivaldi | Built & validated | Not Installed on release test machine |
| Apple Safari | Conversion guide only | Not Installed (macOS + Xcode required) |

---

## Privacy & Known Limitations

- **Privacy:** Zero writing text leaves your device in default Built-in mode. Optional cloud services (LanguageTool Cloud or cloud AI providers) transmit text only after explicit opt-in/action. Optional API keys are stored locally in `storage.local` (not a hardened hardware secrets vault). Full policy: `docs/PRIVACY_POLICY.md`.
- **Known Limitations:**
  - Canvas-based document editors (Google Docs, Microsoft Word Online), browser-internal pages, closed Shadow DOM, and restricted cross-origin iframes are unsupported and reported honestly in the popup.
  - Documents longer than `20,000` characters are checked up to the first `20,000` characters (**Partially checked**).
  - Multi-editor grammar analysis and scores are isolated per field, while binding an AI rewrite preview across focus switches to a stable target-editor label/ID (Phase 27) is not yet implemented — keep focus in the intended editor when clicking **Apply**.

See `CHANGELOG.md` for full `v1.0.0` release details.
