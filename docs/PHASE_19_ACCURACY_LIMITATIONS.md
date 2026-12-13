# WriteRight Phase 19 — Accuracy & Known Limitations

WriteRight's built-in offline engine is a fast, privacy-preserving baseline spell-checker and rule-based grammar checker. It is **not** equivalent to Grammarly's proprietary cloud NLP models or LanguageTool's full server-side rule set.

## 1. Spelling Limitations

- **Vocabulary scope:** The compact dictionary (~25,000+ expanded forms + productive prefixes) covers everyday, business, academic, and modern tech English, but does **not** include rare medical, legal, scientific, or archaic vocabulary. Users can click **Add to dictionary** on any domain-specific term to suppress future flags.
- **Real-word typos:** If a misspelling happens to be another valid English word (e.g., `"form"` instead of `"from"`, `"pubic"` instead of `"public"`, `"their"` instead of `"there"` outside covered contextual patterns), pure dictionary spell-checking cannot detect it without deeper statistical language modeling.
- **Severely garbled words (edit distance >= 3):** Words with 3 or more edits from the intended word may not produce a suggestion.
- **Sentence-start proper nouns:** Mid-sentence capitalized words (e.g., `"Tokyo"`, `"Alice"`, `"Copilot"`) are intentionally skipped to avoid false positives on names, but an uncommon proper noun at the very start of a sentence may still be checked.
- **English-only offline spelling:** The built-in offline dictionary is English (US-leaning). Non-English languages require configuring LanguageTool Cloud or a Local LanguageTool Server.

## 2. Grammar & Contextual Limitations

- **No full syntactic parser or neural coreference:** Built-in rules are deterministic pattern/context rules. Complex nested clauses, long-distance subject-verb agreement (e.g., `"The list of items that were delivered yesterday are on the desk"`), and subtle style/tone issues are outside the built-in offline engine's scope.
- **Multi-error sentence chaining:** When a single sentence contains multiple consecutive spelling and grammar errors (e.g., `"I ma a byo, woh loev to raed book"`), fixing spelling first (`"I am a boy, who love to read book"`) allows subsequent re-checks to surface remaining agreement/article suggestions (`"to read books"`). WriteRight intentionally re-checks after corrections rather than guessing multi-hop rewrites blindly.
- **Ambiguous suggestions are not auto-applied:** Ambiguous or low-confidence spelling candidates are shown with clickable alternatives and excluded from **Accept All** so WriteRight never silently corrupts user intent.
- **20,000-character safety cap:** Documents longer than 20,000 characters are checked up to the first 20,000 characters and marked **Partially checked** rather than falsely showing a green checkmark.

## 3. Recommended Upgrade Paths for Deeper Coverage

Users who want deeper grammar or multilingual coverage can optionally enable:
1. **Local LanguageTool Server** (`http://localhost:8010/v2`) — keeps all text on-device.
2. **LanguageTool Cloud** — requires explicit privacy consent and user credentials/plan.
3. **Optional AI Writing Assistant** — opt-in, explicit selection/approval only, supports local Ollama/LM Studio or cloud providers.
