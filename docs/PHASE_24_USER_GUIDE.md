# WriteRight — Smart Personal Dictionary User Guide

## Quick Add (Fast Whitelist)
1. Open the WriteRight toolbar popup and expand **Personal dictionary**.
2. Type a word (for example `OPNsense` or `bro`) and click **Add**.
3. The word will no longer be flagged as misspelled.

## Adding Meanings, Context & Examples (With Optional Auto-Fill)
1. Click **Add details** (or **Edit**) beside any saved word in your Personal Dictionary list.
2. Optionally type a short context hint (for example `finance` or `river` for `bank`).
3. Choose one of three auto-fill levels — or type fields manually:
   - **Auto-fill details (Level 1 — Offline):** Looks up common slang, abbreviations, technical terms, brands, and multi-meaning words in WriteRight's built-in offline dictionary. Zero internet required.
   - **Online lookup (Level 2 — Optional):** Sends **only the single word** to `dictionaryapi.dev` (never your writing text) and lets you pick from multiple meanings if ambiguous.
   - **AI enrich (Level 3 — Optional):** Uses your already-configured WriteRight AI provider (local Ollama/LM Studio or your own cloud API key) to suggest structured fields, clearly labeled as **AI-generated suggestion** for you to review.
4. Review or edit any field, then click **Save details**. Auto-fill never silently overwrites existing manual text or auto-saves without your confirmation.

## How Formality Context Works
- Words marked **Informal** (like `bro`) are accepted cleanly in casual messages (`"Thanks, bro!"`).
- If you use an **Informal** dictionary word inside a formal letter (`"Dear Sir, bro, I am applying for a job."`), WriteRight will **not** call it misspelled, but will offer an optional purple **Delivery** note reminding you it is informal.
- Unrelated grammar errors (`"I has a bro."`) are always still caught.

## Export & Import (Backup / Transfer)
- Click **Export JSON** to download `writeright-dictionary.json`.
- Choose **Import: Merge** (keeps existing words and skips duplicates) or **Import: Replace**, then click **Import JSON** and select your JSON file.
- Your Personal Dictionary is stored locally on your device and is never sent to AI providers or external servers.
