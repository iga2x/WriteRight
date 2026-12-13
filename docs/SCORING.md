# WriteRight — Writing Score Formula & Specification

WriteRight computes a deterministic, transparent **0–100** writing score in `grammar-engine.js` (`calculateWritingScore`).

> **Note:** This score is WriteRight's own open, deterministic heuristic. It is **not** equivalent to Grammarly's proprietary scoring algorithm.

---

## 1. Non-Scored States

Before computing a numeric score, WriteRight checks the check status and text length so incomplete or failed checks are never presented as perfect writing (`100`):

| State | Condition | Score | Display | Label |
| --- | --- | --- | --- | --- |
| `error` | API/network failure (`status === 'error'`) | `null` | `!` | `Score unavailable` |
| `empty` | `words === 0` or `text.trim().length < 3` | `null` | `–` | `No text to score` |
| `pending` | Check in flight or not yet run (`status === 'idle'` or `'checking'`) | `null` | `…` | `Checking…` |
| `scored` | Check finished (`status === 'done'`) and `words > 0` | `0–100` | `String(score)` | `Overall score` |

---

## 2. Deduplication & Filtering

1. **Dismissed suggestions** are excluded from scoring (they are removed from `s.matches` on dismiss and ignored if marked `dismissed: true`).
2. **Overlapping suggestions** are resolved before summing weights (keeping the higher-weight / longer-span match on any overlapping character range) so overlapping issues are never double-counted.

---

## 3. Issue Weights

Each unresolved, non-overlapping suggestion contributes a deterministic weight based on its category and issue type:

| Issue Type | Category | Weight |
| --- | --- | --- |
| Phrase / sentence-level grammar error | `correctness` | `3.5` |
| Word-level grammar error | `correctness` | `3.0` |
| Spelling error (`misspelling`) | `correctness` | `2.5` |
| Clarity issue (redundancy, wordiness, passive voice) | `clarity` | `2.0` |
| Punctuation / typographical / whitespace error | `correctness` | `1.5` |
| Engagement issue (style, clichés, repetition) | `engagement` | `1.0` |
| Delivery issue (tone, formality, colloquialisms) | `delivery` | `1.0` |

Let $W = \sum_i w_i$ be the total weighted issue score across all non-overlapping unresolved suggestions.

---

## 4. Sentence Structure Factor

For texts with at least **20 words**, WriteRight applies a mild, bounded sentence-structure penalty $P_{\text{struct}} \in [0, 8]$:

- **Average sentence length** above 28 words/sentence:
  $$P_{\text{avg}} = \min\big(4,\; (\text{avgWords} - 28) \times 0.25\big)$$
- **Extreme run-on sentences** (any single sentence with $> 45$ words):
  $$P_{\text{runon}} = \min(4,\; \text{runOnCount} \times 2)$$
- Total structure penalty:
  $$P_{\text{struct}} = \min(8,\; P_{\text{avg}} + P_{\text{runon}})$$

Short texts ($< 20$ words) and normal prose ($\le 28$ words/sentence, no run-ons) receive $P_{\text{struct}} = 0$.

---

## 5. Exponential Decay Formula

To avoid both harsh cliffs to `0` on short texts and excessive penalties on long documents, WriteRight normalizes weighted issues by an effective word count with a floor of `12` words:

$$N_{\text{eff}} = \max(\text{words},\; 12)$$

$$d = \frac{W}{N_{\text{eff}}}$$

$$\text{rawScore} = 100 \cdot e^{-0.85 \cdot d} - P_{\text{struct}}$$

$$\text{score} = \operatorname{clamp}\big(0,\; 100,\; \operatorname{round}(\text{rawScore})\big)$$

### Perfect-Score Guard
A perfect `100` is never awarded while unresolved significant errors remain:
- If `counts.correctness > 0` and `score >= 99` → capped at **`98`**.
- If `counts.clarity > 0` and `score >= 100` → capped at **`99`**.

---

## 6. Reference Examples

| Scenario | Words | Issues | Score |
| --- | --- | --- | --- |
| Clean sentence | 6 | 0 | `100` |
| 1 spelling typo in 5 words | 5 | 1 spelling (`2.5`) | `84` |
| 7 correctness issues in 38 words (5 grammar, 2 spelling) | 38 | 7 (`20.0`) | `64` |
| 3 mixed issues in 450 words | 450 | 3 (`7.5`) | `98` |
| 1 grammar error in 2,000 words | 2,000 | 1 (`3.0`) | `98` (capped below 100) |
| Empty field (`""`) | 0 | 0 | `null` (`–`) |
| API error (`429` / offline) | any | — | `null` (`!`) |
