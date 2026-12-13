# WriteRight — Phase 1: Full Code Audit and Bug Investigation

**Project:** WriteRight — Grammar & Writing Assistant (Chrome Manifest V3 Extension)  
**Version Audited:** `1.0.0`  
**Audit Scope:** `manifest.json`, `background.js`, `content.js`, `popup.html`, `popup.css`, `popup.js`, `welcome.html`, `README.md`, `make-icons.ps1`  
**Status:** Audit complete — **no application code modified** during Phase 1.

---

## 1. Existing Architecture

WriteRight is a zero-dependency Chrome Manifest V3 extension with a two-context message-passing architecture:

```
┌─────────────────────────────────────────┐       chrome.runtime.sendMessage       ┌───────────────────────────────┐      HTTPS POST       ┌─────────────────────────────┐
│ content.js (all frames, document_idle)  │ ─────────────────────────────────────▶ │ background.js (MV3 SW)        │ ────────────────────▶ │ LanguageTool API (/v2/check)│
│ • Field detection & adapters            │ ◀───────────────────────────────────── │ • LRU cache (40 entries)      │ ◀──────────────────── │ (public or self-hosted)     │
│ • Closed Shadow DOM overlay UI          │           { matches, language }        │ • Global 1500ms throttle      │     JSON matches      │                             │
└─────────────────────────────────────────┘                                        └───────────────────────────────┘                       └─────────────────────────────┘
                    ▲                                                                              ▲
                    │ chrome.storage.sync / onChanged                                              │ chrome.storage.sync / local
                    └─────────────────────────────────────── popup.js ─────────────────────────────┘
```

### Subsystem Breakdown

| Subsystem | Location | Current Implementation |
| --- | --- | --- |
| **Manifest & Permissions** | `manifest.json` | MV3. Permissions: `storage`, `activeTab`. Host permissions: `https://api.languagetool.org/*`, optional `*://*/*` for self-hosted servers. Injects `content.js` into `<all_urls>` (`all_frames: true`, `match_about_blank: true`, `run_at: document_idle`). |
| **Grammar Checking Workflow** | `content.js` (`activate`, `refresh`, `scheduleCheck`, `runCheck`) | Activates on `focusin` for eligible fields. Debounces checks by `900ms` (`CHECK_DELAY`; `250ms` on initial idle activation). Skips text with `text.trim().length < 3`. Truncates payload to `20,000` chars (`MAX_CHARS`). Uses monotonic `s.seq` counter to discard stale async responses. |
| **LanguageTool API Integration** | `background.js` (`check`) | Sends `application/x-www-form-urlencoded` POST to `${apiUrl}/check` with `text`, `language` (default `'auto'`, with `preferredVariants: 'en-US,de-DE,pt-BR,ca-ES'`), optional `level: 'picky'`, and optional Premium `username`/`apiKey`. Caches up to 40 results in an in-memory `Map` (LRU) and throttles calls to 1 request per `1500ms`. Increments `checks` counter in `chrome.storage.local`. |
| **Suggestion Generation** | `content.js` (`normalize`, `categorize`, `filterMatches`, `runCheck`) | Maps raw LanguageTool matches to internal objects (`id`, `offset`, `length`, `errorText`, `message`, `title`, `replacements` capped at 5, `category`, `ruleId`, `isSpelling`). Sorts by `offset`, drops overlapping matches greedily, filters session-ignored (`ruleId\|errorText`) and dictionary words (spelling only). No local grammar/contextual rule layer or phrase-level merging. |
| **Text Offset Calculations** | `content.js` (`shiftMatches`, `EditableAdapter.build/locate/range`) | `shiftMatches` computes common prefix/suffix between `oldT` and `newT`, removes matches intersecting the edited range, and shifts trailing match offsets by `delta`. For `contenteditable`, `EditableAdapter.build()` walks DOM text nodes and records `{ node, start, len }` segments, inserting synthetic `\n` for `<br>` and block elements. |
| **Underline Rendering** | `content.js` (`buildUI`, `render`, `TextAdapter.measure`, `EditableAdapter.measure`) | Renders inside a closed Shadow DOM (`<writeright-overlay>`). For `<textarea>`/`<input>`, copies 31 computed CSS properties onto an invisible mirror `<div>`, wraps match ranges in `<span>`s, syncs `scrollTop`/`scrollLeft`, and reads `getClientRects()`. For `contenteditable`, creates DOM `Range`s via `locate()` and reads `getClientRects()`. Clips rects to field bounds and viewport, then draws fixed-position `.ul` divs. A `setInterval` re-renders every `800ms` while a field is active. |
| **Writing Score Calculation** | `content.js` (`renderPanel`, lines 766–769) | Computes `words = (s.text.match(/\S+/g) \|\| []).length`, `weighted = sum(WEIGHT[m.category])` (`correctness: 4, clarity: 2, engagement: 1, delivery: 1`), and `score = words ? clamp(0, 100, round(100 - (weighted / words) * 150)) : 100`. |
| **Accept & Dismiss Functionality** | `content.js` (`applyMatch`, `accept`, `acceptAll`, `ignore`, `addToDictionary`) | Verifies `cur.substr(m.offset, m.length) === m.errorText`, then calls `adapter.replace()` using `document.execCommand('insertText'/'delete')` (with `setRangeText` / `Range` fallbacks). `acceptAll` sorts fixable matches right-to-left and applies non-overlapping fixes. `ignore` adds `ruleId\|errorText` to an in-memory `Set`. `addToDictionary` persists to `chrome.storage.sync`. |
| **Rich-Text Editor Handling** | `content.js` (`resolveField`, `EditableAdapter`) | Walks up `parentElement.isContentEditable` to find the root editable container. Skips `.CodeMirror`, `.cm-editor`, `.monaco-editor`, `.ace_editor`, `.docs-texteventtarget-iframe`, and `data-gramm="false"` / `data-writeright="off"`. |
| **Settings Persistence** | `background.js`, `popup.js`, `content.js` | Stored in `chrome.storage.sync` (`enabled`, `disabledSites`, `dictionary`, `language`, `picky`, `apiUrl`, `username`, `apiKey`). Stats (`fixes`, `checks`) stored in `chrome.storage.local`. `content.js` listens to `chrome.storage.onChanged` for live updates. |
| **Error Handling** | `background.js` (lines 69–85), `content.js` (lines 387–405) | Catches network failures, HTTP `429` (rate limit — retries after 15s), HTTP `413` (too long), and other non-2xx errors. Displays `!` on badge and error text in review panel. Checks `chrome.runtime?.id` (`alive()`) to gracefully `teardown()` if the extension context is invalidated. |

---

## 2. Bugs Discovered & Root Cause Analysis

### Problem A: False Positive Suggestions (`"Possible typo: you repeated a whitespace."`)

* **Severity:** **Critical**
* **Affected Files & Functions:**
  * `content.js`: `EditableAdapter.build()` (lines 203–229), `EditableAdapter.locate()` / `range()` (lines 233–251), `runCheck()` (lines 406–415)
  * `welcome.html`: `.editor` contenteditable markup (lines 51–55)
* **Root Causes:**
  1. **HTML formatting/indentation text nodes are extracted verbatim:** In `EditableAdapter.build()`, every DOM `Text` node (`c.nodeType === 3`) is appended directly via `text += c.nodeValue`. In formatted HTML (such as `welcome.html` lines 51–55, Gmail templates, Notion, or CMS editors), whitespace-only text nodes between block tags (e.g., `"\n        "` between `<div>` and `<p>`, and between `</p>` and `<p>`) are visually collapsed to zero width by the browser, yet WriteRight sends all 8 spaces to LanguageTool. LanguageTool's `WHITESPACE_RULE` flags every single indentation run as `"Possible typo: you repeated a whitespace."`.
  2. **Non-breaking space (`\u00a0`) conversion creates synthetic double spaces:** Line 228 runs `text.replace(/\u00a0/g, ' ')`. Chrome's `contenteditable` routinely inserts `\u00a0` adjacent to regular spaces (e.g., `"word \u00a0word"` or trailing `\u00a0`), which converts into `"  "` and triggers false `WHITESPACE_RULE` matches.
  3. **Collapsed inline whitespace is not normalized according to CSS `white-space`:** In standard HTML (`white-space: normal`), runs of spaces/newlines/tabs collapse to a single space, and leading/trailing whitespace in block elements is ignored visually. Because `build()` does not respect HTML whitespace collapsing, invisible whitespace produces matches with empty `getClientRects()` — invisible in the editor, yet inflating the badge count, cluttering the review panel, and tanking the writing score.
  4. **Synthetic `\n` offsets are unlocatable:** `build()` inserts `'\n'` for `<br>` and block boundaries without corresponding `segs` entries. Any match touching a synthetic `\n` causes `locate()` / `range()` to return `null`, making the match un-underlineable and un-fixable.
* **Recommended Fixes:**
  1. In `EditableAdapter.build()`, ignore inter-block whitespace-only text nodes (text nodes containing only whitespace between block elements or at the start/end of a block when `white-space` is not `pre`/`pre-wrap`), and maintain an accurate character-index map (`plainOffset -> { node, nodeOffset }`) when collapsing runs of HTML whitespace so DOM ranges remain exact.
  2. Filter out `WHITESPACE_RULE` matches that correspond to zero-rect / invisible whitespace or leading/trailing line indentation in `contenteditable` editors.
  3. Deduplicate identical/overlapping whitespace matches and ensure `EditableAdapter.replace()` returns a boolean indicating whether the DOM range was actually located and replaced.

---

### Problem B: Missed Grammar Errors (`"Their going to the store yesterday, and she don't know what happened."`)

* **Severity:** **High**
* **Affected Files & Functions:**
  * `background.js`: `check()` (lines 42–94), `DEFAULTS` (lines 6–15)
  * `content.js`: `runCheck()` (lines 372–422), `normalize()` (lines 350–364)
* **Root Causes:**
  1. **No contextual tense/homophone harmonization layer:** WriteRight relies 100% on raw LanguageTool `/v2/check` responses. For `"Their going to the store yesterday, and she don't know what happened."`, LanguageTool either misses `"Their going"` or only suggests `"They're going"` (fixing the homophone in isolation). It does **not** reconcile `"Their going"` with the past-time adverbial `"yesterday"` in the same clause to suggest `"They went"`.
  2. **Greedy overlap filtering drops phrase-level matches (`content.js` lines 408–411):**
     ```javascript
     .sort((a, b) => a.offset - b.offset);
     let lastEnd = -1;
     matches = matches.filter((m) => (m.offset >= lastEnd ? ((lastEnd = m.offset + m.length), true) : false));
     ```
     Because the sort has no secondary comparator (`b.length - a.length` or category/priority tie-breaker), if two matches start at the same offset (e.g., a single-word match `"Their"` and a multi-word phrase match `"Their going"`), the shorter match can win and silently discard the broader phrase correction.
  3. **Default `language: 'auto'` on short English inputs:** On short sentences, `auto` language detection can weaken English-specific grammar rules compared to explicit `en-US` detection/fallback.
* **Recommended Fixes:**
  1. Add a lightweight, deterministic **contextual grammar post-processor / local rule module** (no external dependencies or AI required) that runs alongside LanguageTool results to catch high-confidence contextual errors that LanguageTool's free tier misses — specifically:
     * Homophone + progressive verb + past-time marker (`yesterday`, `last night/week/month/year`, `earlier`, `ago`): e.g., `"Their going ... yesterday"` → `"They went"` (and `"Their going"` without past-time marker → `"They're going"`).
     * Auxiliary/modal verb form mismatches (e.g., `"to returned"` → `"to return"`, `"I has"` → `"I have"`, `"she don't"` → `"she doesn't"` as fallback if API misses).
  2. Update overlap resolution in `runCheck()` to sort by `a.offset - b.offset || b.length - a.length` (preferring broader, phrase-level corrections over isolated single-word fragments).

---

### Problem C: Incomplete Suggestions (`"Me and him was planning to visit Japan."` → `"He and I were planning to visit Japan."`)

* **Severity:** **High**
* **Affected Files & Functions:**
  * `content.js`: `runCheck()` (lines 406–415), `normalize()` (lines 350–364), `applyMatch()` (lines 688–696), `acceptAll()` (lines 710–723)
* **Root Causes:**
  1. **Isolated word-by-word replacements from LanguageTool:** For `"Me and him was planning to visit Japan."`, LanguageTool treats pronoun case (`"Me and him"` or `"Me"`) and subject-verb agreement (`"was"` → `"were"`) as separate, independent token rules (or misses one of them entirely because `"Me and him"` is not parsed as a plural nominative compound subject).
  2. **No compound phrase-level correction or adjacent-match merging:** `content.js` has no mechanism to recognize compound grammatical constructions spanning multiple words (e.g., object-case compound subjects + singular verb: `"Me and him was"` / `"Him and me was"` / `"Me and her is"` → `"He and I were"` / `"She and I are"`). Accepting one isolated suggestion leaves the sentence half-grammatical (`"He and I was planning..."`) and forces another 2.4s+ debounce/throttle cycle.
  3. **Overlap tie-breaking favors shorter spans:** As in Problem B, `sort((a, b) => a.offset - b.offset)` does not prefer phrase-level replacements over single-word ones.
* **Recommended Fixes:**
  1. Implement phrase-level compound grammar rules in the local post-processor that detect and replace complete erroneous phrases as a single suggestion:
     * Compound subject pronoun case + verb agreement (e.g., `Me and him was` → `He and I were`, `Me and her was` → `She and I were`, `Him and me is` → `He and I are`, `Me and him` in subject position → `He and I`).
     * Merge or supersede overlapping/adjacent partial LanguageTool matches whenever a complete phrase-level correction covers the span.
  2. Ensure `accept()` and `acceptAll()` apply the full phrase replacement cleanly in a single undoable edit (`execCommand('insertText')`).

---

### Problem D: Incorrect Writing Score

* **Severity:** **High**
* **Affected Files & Functions:**
  * `content.js`: `WEIGHT` (line 19), `renderPanel()` (lines 760–790)
* **Root Causes:**
  1. **Overly harsh linear penalty formula collapses to `0`:**
     ```javascript
     const WEIGHT = { correctness: 4, clarity: 2, engagement: 1, delivery: 1 };
     const score = words ? Math.max(0, Math.min(100, Math.round(100 - (weighted / words) * 150))) : 100;
     ```
     With 7 `correctness` suggestions (`weighted = 28`) in 38 words:
     $$\text{score} = 100 - \frac{28}{38} \times 150 = 100 - 110.53 = -10.53 \xrightarrow{\text{clamp}} 0$$
     Any text with more than 1 correctness issue per 6 words hits `0`. Even a single typo in a 5-word sentence produces `100 - (4/5)*150 = -20 → 0`.
  2. **Displays `100` when checks haven't completed, failed, or text is unchecked:**
     In `renderPanel()`, `score` is calculated from `s.matches` regardless of `s.status`. When `s.status` is `'idle'`, `'checking'`, or `'error'` (e.g., rate limit 429 or network error), `s.matches` is empty (`[]`), so the panel displays a green **100** score even for text full of obvious grammar errors. Similarly, changing language or strict mode clears `active.matches = []` (line 941), flashing **100** until the next check returns.
  3. **Cache key (`panelSig`) misses same-length word count changes:** Line 762 keys on `s.text.length` rather than word count or text hash, so replacing a letter with a space does not trigger a score recalculation.
  4. **No guard against unknown categories:** If `WEIGHT[m.category]` were ever `undefined`, `weighted` becomes `NaN` and the ring renders `"NaN"`.
* **Recommended Fixes:**
  1. Replace the linear cliff with a smooth, bounded asymptotic/exponential decay curve (e.g., `Math.round(100 * Math.exp(-k * (weighted / Math.max(words, MIN_WORDS))))` or a calibrated density curve with a minimum effective word denominator like `Math.max(words, 10)`), so:
     * 0 issues → `100`
     * 1 typo in 5–10 words → ~`80–88` (not `0`)
     * 7 issues in 38 words → ~`45–65` (reflecting significant issues without hitting `0`)
     * Severe/dense errors approach a realistic floor (e.g., `10–25`), only approaching `0` on near-unreadable text.
  2. Handle non-ready states explicitly in `renderPanel()`: show `–` (or `…` while checking, `!` on error, `–` when `< 3` chars) instead of `100` when `s.status !== 'done'` or `words === 0`.
  3. Guard `WEIGHT[m.category] ?? 1` and include `words` (and `s.error`) in `panelSig`.

---

### Problem E: Null Values Displayed in UI (`"null"`)

* **Severity:** **High**
* **Affected Files & Functions:**
  * `content.js`: `normalize()` (lines 350–364), `visibleText()` (line 56), `showCard()` (lines 635–667), `renderPanel()` (lines 760–810), `panelItem()` (lines 812–834), `runCheck()` (line 401), `chrome.storage.sync.get` (line 950)
  * `background.js`: `onMessage` catch handler (line 34), `check()` language extraction (lines 89–93)
  * `popup.js`: stats rendering (lines 26–27)
* **Root Causes:**
  1. **Unchecked `null` / `undefined` in `replacements` (`content.js` line 359):**
     `(raw.replacements || []).slice(0, 5).map((r) => r.value)` does not filter out null/undefined entries or literal `"null"` strings from API responses. Passing `null` to `visibleText()` crashes on `.trim()`, while literal `"null"` renders directly as a suggestion button.
  2. **String interpolation of potentially null fields (`content.js` line 821):**
     `panelItem()` builds the header via `` `${c.label} · ${m.title}` ``. If `m.title` is `null` or `undefined` (or if a LanguageTool rule returns `"null"` in `shortMessage` / `category.name` / `message`), template interpolation turns it into the literal string `"null"`.
  3. **Error stringification of `null` (`background.js` line 34 → `content.js` line 401 & 805):**
     `String((e && e.message) || e)` evaluates to `"null"` if a rejected promise passes `null`. Since `"null"` is a truthy string, `s.error` stores `"null"` and `renderPanel()` displays `"null"` in `.p-empty`.
  4. **Language name fallback (`background.js` lines 89–93):**
     If `data.language.detectedLanguage.name` or `data.language.name` is `null` or `"null"`, it is not sanitized before reaching `s.language` in `renderPanel()`.
  5. **Uncaught `CATS[m.category]` / `WEIGHT[m.category]` lookup:** No fallback to `CATS.correctness` if an unexpected category string occurs.
  6. **Storage merge overwrites defaults with `null`:** `settings = { ...DEFAULTS, ...s }` (`content.js` line 950) and `stats.fixes.toLocaleString()` (`popup.js` lines 26–27) do not guard against `null` values in storage.
* **Recommended Fixes:**
  1. Add a strict `safeStr(val, fallback = '')` sanitizer helper that treats `null`, `undefined`, and literal `'null'`/`'undefined'` (for metadata/language/title/error fields) as empty/fallback values.
  2. In `normalize()`, filter `replacements` with `.filter((r) => r && typeof r.value === 'string' && r.value !== 'null')`, sanitize `title`, `message`, `errorText`, and guard `offset`/`length` as finite non-negative integers.
  3. In `visibleText(t)`, guard `if (t == null) return '';`.
  4. In `background.js`, sanitize `error` and `language` so `null`/`"null"` is never returned.
  5. In `renderPanel()`, `panelItem()`, `showCard()`, and `popup.js`, guard all displayed fields and category lookups (`CATS[m.category] || CATS.correctness`).

---

### Problem F: Incorrect Suggestion Categorization

* **Severity:** **High**
* **Affected Files & Functions:**
  * `content.js`: `categorize()` (lines 337–348)
  * `background.js` / `content.js`: `DEFAULTS.picky` (default `false`)
* **Root Causes:**
  1. **Precedence bug forces Clarity/Engagement/Delivery rules into `correctness`:**
     In `categorize()` (lines 341–344), `type === 'grammar'` is checked **before** `clarity` and `engagement`. Any LanguageTool rule in `REDUNDANCY`, `PLAIN_ENGLISH`, `WORDINESS`, `STYLE`, or `COLLOQUIALISMS` that carries `issueType: 'grammar'` is prematurely bucketed into `correctness`.
  2. **Catch-all `return 'delivery'` misclassifies typos and punctuation as Delivery:**
     Line 347 returns `'delivery'` for anything unmatched. Consequently:
     * `TYPOGRAPHY` (including `WHITESPACE_RULE`, quotes, dashes) falls through to **Delivery** instead of **Correctness**.
     * `CAPITALIZATION` (LanguageTool's actual category ID in many versions, distinct from `CASING`) and `MISC` fall through to **Delivery**.
  3. **Word duplication typo (`"the the"`) misclassified as `clarity`:**
     Line 345 maps `type === 'duplication'` to `clarity`. LanguageTool's `ENGLISH_WORD_REPEAT_RULE` (`"the the"`) has `issueType: 'duplication'`, which is an accidental typing error (**Correctness**), whereas stylistic repetition (`REPETITIONS_STYLE`) is **Engagement**.
  4. **Missing explicit category & rule mappings for all four categories:**
     * **Correctness** misses `CAPITALIZATION`, `TYPOGRAPHY`, `COMMONLY_CONFUSED_WORDS`, `WHITESPACE`, `MISC` spelling/grammar/duplication rules (`ENGLISH_WORD_REPEAT_RULE`).
     * **Clarity** misses `PASSIVE_VOICE`, `SIMPLIFICATION`, `CONCISENESS`, `JARGON`, `READABILITY`, `WORDY`.
     * **Engagement** misses `CLICHES`, `VOCABULARY`, `VARIETY`, `IDIOM`, `AMERICAN_ENGLISH_STYLE`, `BRITISH_ENGLISH_STYLE`.
     * **Delivery** has no explicit rules at all — it should explicitly match `COLLOQUIALISMS`, `NONSTANDARD_PHRASES`, `FORMALITY`, `TONE`, `POLITENESS`, `REGISTER`, `GENDER_NEUTRALITY`, `INCLUSIVE_LANGUAGE`, `SLANG`, `PROFANITY`, and `issueType` in `['register', 'inconsistency', 'locale-violation']`.
  5. **Non-picky default suppresses style/clarity/delivery rules:** Because `picky` defaults to `false`, LanguageTool omits most Clarity, Engagement, and Delivery rules unless the user enables Strict Mode, making the panel appear heavily skewed toward Correctness.
* **Recommended Fixes:**
  1. Rewrite `categorize(raw)` with explicit, priority-ordered classification across `rule.id`, `rule.category.id`, and `rule.issueType`:
     * **Delivery** (explicit): `COLLOQUIALISMS`, `NONSTANDARD_PHRASES`, `FORMALITY`, `TONE`, `POLITENESS`, `REGISTER`, `GENDER_NEUTRALITY`, `INCLUSIVE_LANGUAGE`, `SLANG`, `PROFANITY`, or `issueType` in `['register', 'locale-violation']`.
     * **Clarity** (explicit): `REDUNDANCY`, `PLAIN_ENGLISH`, `WORDINESS`, `PASSIVE_VOICE`, `CONCISENESS`, `SIMPLIFICATION`, `JARGON`, `READABILITY` (checked *before* generic `issueType === 'grammar'`).
     * **Engagement** (explicit): `STYLE`, `REPETITIONS_STYLE`, `CREATIVE_WRITING`, `CLICHES`, `VOCABULARY`, `VARIETY`, `IDIOM`, `issueType === 'style'`.
     * **Correctness** (explicit + safe default): `TYPOS`, `GRAMMAR`, `CASING`, `CAPITALIZATION`, `CONFUSED_WORDS`, `COMMONLY_CONFUSED_WORDS`, `PUNCTUATION`, `TYPOGRAPHY`, `COMPOUNDING`, `SEMANTICS`, `WHITESPACE`, `issueType` in `['misspelling', 'grammar', 'typographical', 'whitespace', 'duplication', 'uncategorized']`.
  2. Add unit tests verifying representative rules for all four categories (`correctness`, `clarity`, `engagement`, `delivery`).

---

### Additional Bugs Discovered During Audit

| ID | Severity | File & Location | Description & Root Cause | Recommended Fix |
| --- | --- | --- | --- | --- |
| **G1** | **High** | `content.js:75` & `welcome.html:60` | **Single-line `<input>` on `welcome.html` is completely ignored.** `isEligibleTextField()` returns `false` when `el.getAttribute('spellcheck') === 'false'`, and `welcome.html` line 60 sets `spellcheck="false"` on its demo `<input type="text">`. (`<textarea>` and `contenteditable` do not have this check.) | Remove the `spellcheck="false"` rejection (or only skip explicit opt-outs `data-gramm="false"` / `data-writeright="off"`), since sites commonly set `spellcheck="false"` to disable native red squiggles in favor of custom editors/extensions. |
| **G2** | **Medium** | `background.js:54–57` | **Throttle race condition.** Concurrent `check()` calls read the same `lastRequestAt`, sleep the same duration, and fire `fetch()` simultaneously, risking `429` rate limits. | Reserve the next slot atomically before `await sleep()`: `const next = Math.max(Date.now(), lastRequestAt + MIN_INTERVAL_MS); lastRequestAt = next; if (next > Date.now()) await sleep(next - Date.now());`. |
| **G3** | **Medium** | `content.js:268–285, 688–696` | **Silent replacement failure in `EditableAdapter`.** If `this.range(start, end)` returns `null`, `replace()` returns silently, yet `applyMatch()` removes the match and increments `fixes`. | Have `replace()` return a boolean (`true` only if replacement actually changed text) and check it in `applyMatch()`. |
| **G4** | **Medium** | `content.js:920, 531–535` | **Leaked `800ms` render interval.** `setInterval` is never cleared in `teardown()` and forces full DOM walk / mirror layout reflow every 800ms even when idle. | Store interval ID and clear it in `teardown()`; consider `ResizeObserver` / `MutationObserver` or skip full reflow when rect & text are unchanged. |
| **G5** | **Low** | `content.js:356, 691` | **Deprecated `String.prototype.substr`.** Used in `normalize()` and `applyMatch()`. | Replace with `text.slice(offset, offset + length)`. |
| **G6** | **Low** | `content.js:710–723` | **`acceptAll()` triggers redundant `scheduleCheck` calls** inside the loop (via `applyMatch -> refresh`) and can skip fixes if a `contenteditable` replacement alters adjacent offsets. | Suppress intermediate `scheduleCheck` during `acceptAll()` and schedule one check after all fixes are applied. |

---

## 3. Testing Requirements (For Phase 2 Verification)

No fix may be marked complete without executing and verifying the following tests:

1. **Problem A — False Positive Whitespace Tests:**
   * Load `welcome.html` and click into the `contenteditable` `.editor` box (which contains indented `<p>` tags and `<br />`). Confirm **zero** `"Possible typo: you repeated a whitespace."` suggestions appear.
   * Test `contenteditable` with `&nbsp;` (`\u00a0`) next to spaces and multi-paragraph HTML indentation. Confirm offsets align with visible text and underlines render accurately on actual errors (`recieved`, `the the`, `Its`, `you patience`).
   * Verify genuine double spaces typed by the user in a `<textarea>` or inline inside a paragraph are handled cleanly without duplicate matches.

2. **Problem B — Missed Grammar Error Tests:**
   * Input: `"Their going to the store yesterday, and she don't know what happened."`
   * Verify `"Their going"` is flagged and suggests `"They went"` (contextually matching `"yesterday"`).
   * Verify `"don't"` is flagged and suggests `"doesn't"`.
   * Verify `"Their going to the store tomorrow."` suggests `"They're going"` (not `"They went"`).
   * Verify applying both fixes yields `"They went to the store yesterday, and she doesn't know what happened."` with 0 remaining errors.

3. **Problem C — Complete Phrase Suggestion Tests:**
   * Input: `"Me and him was planning to visit Japan."`
   * Verify a **single complete phrase suggestion** covers `"Me and him was"` → `"He and I were"` (not isolated `"Me"` or `"was"` fragments).
   * Verify accepting the suggestion in one click produces `"He and I were planning to visit Japan."` and supports `Ctrl+Z` undo.
   * Test variants: `"Me and her was..."` → `"She and I were..."`, `"Him and me is..."` → `"He and I are..."`.

4. **Problem D — Writing Score Edge-Case Tests:**
   * 38 words with 7 correctness suggestions → score is realistic (e.g., `40–65`, **not `0`**).
   * 5 words with 1 typo → score is realistic (e.g., `75–88`, **not `0`**).
   * Text with obvious errors while `status === 'checking'` or `status === 'error'` → score displays pending/unavailable indicator (`…` / `–`), **not `100`**.
   * Clean text after `status === 'done'` with 0 issues → score displays `100`.

5. **Problem E — Null / Undefined UI Safety Tests:**
   * Feed mocked API responses containing `null` / `undefined` / `"null"` in `shortMessage`, `message`, `replacements[i].value`, `rule.category.name`, `language.detectedLanguage.name`, and `error`.
   * Verify the literal text `"null"` or `"undefined"` or `"NaN"` **never** appears anywhere in the suggestion card, review panel, badge tooltip, or popup.

6. **Problem F — Categorization Tests:**
   * Verify spelling/grammar/punctuation/typography/`"the the"`/`"Their going"` → **Correctness** (red).
   * Verify redundancy/wordiness/passive voice (e.g., `"very unique"`, `"in order to"`) → **Clarity** (blue).
   * Verify style/cliché/stylistic repetition → **Engagement** (green).
   * Verify colloquialisms/nonstandard/informal tone (e.g., `"irregardless"`) → **Delivery** (purple).
   * Confirm review panel category counters match the underline colours.

7. **Regression & MV3 Compatibility Tests:**
   * Confirm `<textarea>`, `contenteditable`, and `<input type="text">` (including `welcome.html` line 60) all activate, underline, show cards, accept, dismiss, and undo cleanly.
   * Confirm popup settings (global toggle, per-site toggle, language, strict mode, personal dictionary, custom server) persist and apply cleanly.
   * Confirm existing UI, branding (`#15c39a` green, 4 category colours, Shadow DOM isolation), and Manifest V3 compliance are completely preserved.
