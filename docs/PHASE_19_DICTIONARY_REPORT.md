# WriteRight Phase 19 — Offline Dictionary & Packaging Report

## 1. Architecture Evaluation: Hunspell vs. Full SymSpell vs. Compact Morphological SymSpell

| Approach | Uncompressed Size | Runtime Init | External Dependencies | License Considerations | Verdict |
|---|---|---|---|---|---|
| Full Hunspell `en_US.dic` + `.aff` | ~650 KB – 1.2 MB | Requires affix parser | Needs Hunspell/nspell engine | MPL / GPL / LGPL (varies by upstream SCOWL build) | Heavy for MV3 content script injection on every frame |
| Full SymSpell 82k frequency table | ~1.3 MB | ~150–300 ms | SymSpell frequency corpus | MIT (SymSpell) + CC-BY / corpus license | Too large to inject into every content script frame |
| **WriteRight Compact Morphological SymSpell (`spell-engine.js`)** | **~33 KB source (~13 KB zipped)** | **~50–70 ms lazy singleton** | **Zero** | **100% original project code (no third-party dictionary redistribution)** | **Selected** |

## 2. Dictionary Coverage & Performance

- **Base lemmas:** ~4,600 frequency-tiered English core words across 3 tiers (Tier 1 ultra-high-frequency, Tier 2 everyday/academic/business, Tier 3 modern tech/web vocabulary, irregular verbs, irregular plurals, and common contractions).
- **Morphological expansion:** Deterministic English inflection generator expands Tier 1 & Tier 2 base lemmas at lazy-init time into **25,000+ valid inflected English forms** (`-s`, `-es`, `-ies`, `-ed`, `-ied`, `-ing`, `-er`, `-est`, `-ly`, `-ness`, CVC doubling), while blocking invalid vowel-stem artifacts (`eraed`, `ideaed`) and known uncountable/typo traps (`informations`, `alot`, `irregardless`).
- **Productive prefix recognition:** Recognizes common English prefixes (`un-`, `in-`, `im-`, `ir-`, `il-`, `dis-`, `re-`, `non-`, `pre-`, `mis-`, `over-`, `under-`, `out-`, `sub-`, `auto-`, `de-`, `inter-`, `multi-`, `post-`, `semi-`, `super-`) over known stems of length >= 4.
- **Lookup complexity:** SymSpell edit-distance-1 delete index + O(L) adjacent transposition check + Damerau-Levenshtein distance verification.
- **Measured performance:** Lazy singleton initializes once (~50–70 ms); checking a 20,000-character document completes in < 150 ms in Node.js without re-indexing.
- **Package impact:** Adds ~33 KB uncompressed (~13 KB compressed inside `dist/writeright-1.0.0.zip`), keeping the total production ZIP under 100 KB.

## 3. Licensing

`spell-engine.js` is authored directly as part of the WriteRight project with zero external npm dependencies and no bundled third-party Hunspell or SCOWL dictionary files. There are no copyleft (GPL/LGPL) or attribution-encumbered corpus files in the production package.
