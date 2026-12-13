# WriteRight — a Grammarly-style Chrome extension

Real-time grammar, spelling, punctuation and style checking in (almost) every text box on the web.

## Features

- **Works everywhere**: `<textarea>`, text `<input>`, and rich-text `contenteditable` editors (Gmail, LinkedIn, Reddit, Notion, and more), including iframes.
- **Colour-coded underlines** in Grammarly's four categories: Correctness (red), Clarity (blue), Engagement (green), Delivery (purple).
- **Suggestion cards**: hover or click an underline, then apply a fix in one click, dismiss it, or add the word to your dictionary.
- **Status badge** in the corner of the active field shows the issue count. While a check runs, it shows a spinner.
- **Review panel** with an overall writing score, counts per category, a list of every suggestion, and **Accept all**.
- **Underlines follow your typing**: offsets shift as you type, so underlines stay in place until the next check comes back.
- **Fixes support undo**: changes go through `execCommand('insertText')`, so <kbd>Ctrl</kbd>+<kbd>Z</kbd> works, and so do React/ProseMirror/Draft-style editors.
- **Popup settings**: global on/off, per-site on/off, language (or auto-detect), strict mode, personal dictionary, a custom or self-hosted server, and LanguageTool Premium credentials.
- **Isolated UI**: all overlay UI lives in a closed Shadow DOM, so page CSS can't break it.

## Install (developer mode)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this `writeright` folder.
4. A welcome/demo page opens with sample text full of mistakes. Click into it.

## How it works

```
content.js  ──(text)──▶  background.js  ──HTTPS──▶  LanguageTool API (/v2/check)
    ▲                          │
    └──────(matches)───────────┘
```

| File | Role |
| --- | --- |
| `manifest.json` | MV3 manifest |
| `background.js` | Service worker: calls the API, caches results (LRU), and throttles requests |
| `content.js` | Finds fields, mirrors textarea layout to measure text positions, draws underlines, and handles the card, badge and panel |
| `popup.html/css/js` | Toolbar popup with settings and stats |
| `welcome.html` | Demo page (it loads `content.js` itself because content scripts don't run on extension pages) |

## Grammar engine

By default, WriteRight uses its **Built-in offline grammar checker** (zero internet, no API key, no Docker required).

For optional deeper multi-language checking, you can switch in the popup to **LanguageTool Cloud** (with your authorized LanguageTool plan and explicit privacy consent) or self-host a **Local LanguageTool Server**:

```powershell
docker run -d --name languagetool -p 8010:8010 erikvl87/languagetool
```

Then open the popup → **Grammar checking**, choose **Local LanguageTool Server** (`http://localhost:8010/v2`), click **Save**, and click **Test Connection**.

## Opting a field out

Add `data-gramm="false"` or `data-writeright="off"` to an element. Code editors (CodeMirror, Monaco, Ace) are skipped automatically, and so are inputs that look like usernames, emails, searches or passwords.

## Limitations

- Google Docs draws text on a canvas, so it isn't supported (Grammarly uses a special integration there).
- Only the first 20,000 characters of a field are checked.
