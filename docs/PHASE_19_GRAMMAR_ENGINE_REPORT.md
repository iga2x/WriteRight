# WriteRight Phase 19 — Offline Spelling & Grammar Engine Report

## 1. Root Cause of Missed Misspellings

During a live Chrome test on GitHub Copilot with:
> `"I ma a byo, woh loev to raed book"`

WriteRight displayed a green checkmark (`✓`) instead of spelling suggestions. The Phase 19 audit identified three distinct root causes:

1. **No offline dictionary or general spell-checker:** `grammar-engine.js` previously contained only a 12-word hardcoded `COMMON_SPELLING_MAP`. In Built-in (Offline) mode, any unknown misspelling (`ma`, `byo`, `woh`, `loev`, `raed`, `mesage`) was silently ignored.
2. **Missing contextual grammar rules:** Built-in mode lacked rules for 3rd-person singular verbs (`He go`), indefinite article agreement (`a orange`, `an book`), demonstrative agreement (`This are`, `These is`), modal+`of` (`should of`), comparative `than` (`better then`), `your welcome`, and bare singular nouns (`to read book`).
3. **Premature green checkmark in `content.js`:** `updateBadge()` fell through to `badge ok` (`✓`) whenever `matches.length === 0`, even if `status === 'idle'`, `status === 'checking'`, text was below `minChars`, or the document exceeded the 20,000-character safety limit (`partial`).

## 2. Architecture Upgrades

### A. Offline SymSpell Spell-Checker (`spell-engine.js`)
- Added [spell-engine.js](file:///d:/Projects/New%20folder/writeright/spell-engine.js), loaded before `grammar-engine.js` in [manifest.json](file:///d:/Projects/New%20folder/writeright/manifest.json) and [welcome.html](file:///d:/Projects/New%20folder/writeright/welcome.html).
- Uses a lazy-initialized singleton SymSpell delete-index + Optimal String Alignment (Damerau-Levenshtein) distance with adjacent transposition scoring, frequency ranking, and bigram context boosts.
- Preserves exact original character offsets, capitalization, contractions, possessives, hyphenated compounds, and user personal dictionary entries.
- Skips URLs, emails, handles, hashtags, ALL-CAPS acronyms, camelCase/snake_case code identifiers, alphanumeric tokens (e.g. `5pm`), and mid-sentence capitalized proper nouns.

### B. Contextual Grammar Expansion (`grammar-engine.js`)
- Integrated `WriteRightSpell.checkSpelling()` inside `processMatches()` with overlap resolution ensuring phrase-level grammar rules (`WR_UNCOUNTABLE_AGREEMENT`, `WR_TIME_FORMAT`, `WR_ALOT`, etc.) and LanguageTool matches never conflict with or duplicate generic spelling suggestions.
- Added Rules 18–24:
  - `WR_SVA_THIRD_PERSON`: `He/She/It` + base verb (excluding questions/modals/causatives like `"Does he go"`, `"Let it go"`).
  - `WR_ARTICLE_AN` / `WR_ARTICLE_A`: vowel-sound vs. consonant-sound indefinite article agreement (handling silent `h` like `"an hour"` and consonant-sound `u/eu/o` like `"a university"`).
  - `WR_DEMONSTRATIVE_PLURAL` / `WR_DEMONSTRATIVE_SINGULAR`: `This/That are/were` → `These/Those`, `These/Those is/was` → `This/That`.
  - `WR_MODAL_OF`: `could/would/should/must of` → `... have`.
  - `WR_COMPARATIVE_THAN`: `better/more/less/... then` → `... than`.
  - `WR_YOUR_WELCOME`: `your welcome` → `you're welcome`.
  - `WR_BARE_SINGULAR_NOUN`: `to read/write book/story/letter/article/email` at clause end (medium confidence with plural and article alternatives).
- Protected `applyAllCorrectionsToState()` and `acceptAll()` so ambiguous or low-confidence suggestions are never blindly auto-applied.

### C. UI & Status Indicator Fixes (`content.js`)
- Separated **Spelling** and **Grammar & Style** sections in the review panel (`renderPanel`), and exposed alternative candidate buttons for multi-option / ambiguous spelling matches.
- Updated `updateBadge()` so the badge honestly reflects:
  - `!` (`badge error`): Checking unavailable
  - `…` (`badge checking`): Checking
  - `N` (`badge count`): Issues found
  - `W` (`badge idle`): Ready / not yet checked / below minimum length
  - `~` (`badge partial`): Partially checked (> 20,000 characters, no issues in checked portion)
  - `✓` (`badge ok`): Verified `done` with 0 issues on checked text

## 3. Offline Capabilities Summary

Works 100% offline with zero internet, zero Docker, zero LanguageTool, zero AI, and zero API keys:
- General English spelling detection and ranked suggestions
- Subject-verb agreement, tense harmonization, compound subjects, uncountable nouns
- Articles (`a`/`an`), demonstratives (`this`/`these`), confused words, punctuation spacing, repeated words
- Personal dictionary, Accept, Dismiss, Accept All (high-confidence only), Undo, and Writing Score
