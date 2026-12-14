// WriteRight — Smart Personal Dictionary with Meanings & Contextual Usage
// Local-first, zero external API dependencies, backward-compatible with legacy string word lists.
// Works in Chrome MV3 content/popup scripts (globalThis.WriteRightDictionary) and Node.js (module.exports).
((root) => {
  'use strict';

  const VALID_FORMALITY = new Set(['neutral', 'informal', 'formal', 'technical']);
  const VALID_CATEGORIES = new Set([
    'custom', 'informal', 'abbreviation', 'acronym', 'technical',
    'brand', 'proper-noun', 'regional', 'dialect', 'name',
  ]);

  const FORMAL_CONTEXT_RE =
    /\b(dear\s+(?:sir|madam|mr\.?|ms\.?|mrs\.?|dr\.?|hiring\s+manager|committee)|to\s+whom\s+it\s+may\s+concern|i\s+am\s+(?:writing\s+to\s+apply|applying\s+for\s+(?:a\s+)?(?:job|position|role))|sincerely|respectfully|yours\s+faithfully|yours\s+sincerely|best\s+regards|formal\s+request|cover\s+letter)\b/i;

  // Level 1: Compact, 100% original built-in offline lexicon for common slang, abbreviations,
  // technical terms, brand names, and multi-meaning ambiguous words (zero copyrighted data).
  const BUILTIN_LEXICON = {
    bro: {
      senses: [{
        label: 'Informal address / brother',
        definition: 'Informal shortening of brother; also used as a friendly form of address.',
        partOfSpeech: 'Noun / form of address',
        category: 'informal',
        formality: 'informal',
        language: 'English',
        relatedWords: ['brother', 'sibling'],
        usageContexts: ['Casual conversation', 'messaging', 'social media'],
        synonyms: ['buddy', 'mate', 'pal'],
        examples: ['Thanks, bro!', 'My bro helped me yesterday.', 'Hey bro, how are you?'],
      }],
    },
    gonna: {
      senses: [{
        label: 'Informal contraction of "going to"',
        definition: 'Informal spoken or casual written contraction of "going to".',
        partOfSpeech: 'Contraction / informal expression',
        category: 'informal',
        formality: 'informal',
        language: 'English',
        relatedWords: ['going to'],
        usageContexts: ['Casual conversation', 'messaging', 'social media'],
        synonyms: ['going to'],
        examples: ['I am gonna call you later.', 'Are you gonna join us?'],
      }],
    },
    wanna: {
      senses: [{
        label: 'Informal contraction of "want to"',
        definition: 'Informal spoken or casual written contraction of "want to".',
        partOfSpeech: 'Contraction / informal expression',
        category: 'informal',
        formality: 'informal',
        language: 'English',
        relatedWords: ['want to'],
        usageContexts: ['Casual conversation', 'messaging', 'social media'],
        synonyms: ['want to'],
        examples: ['Do you wanna grab lunch?'],
      }],
    },
    btw: {
      senses: [{
        label: 'Abbreviation ("by the way")',
        definition: 'Abbreviation for "by the way", used to introduce a side remark or additional point.',
        partOfSpeech: 'Abbreviation',
        category: 'abbreviation',
        formality: 'informal',
        language: 'English',
        relatedWords: ['by the way'],
        usageContexts: ['Messaging', 'casual emails', 'social media'],
        synonyms: ['incidentally', 'by the way'],
        examples: ['BTW, I will contact you tomorrow.', 'BTW, the meeting moved to 3 PM.'],
      }],
    },
    api: {
      senses: [{
        label: 'Application Programming Interface',
        definition: 'Application Programming Interface — a set of rules allowing software applications to communicate.',
        partOfSpeech: 'Acronym / Noun',
        category: 'acronym',
        formality: 'technical',
        language: 'English',
        relatedWords: ['endpoint', 'interface', 'SDK'],
        usageContexts: ['Software engineering', 'technical documentation'],
        synonyms: ['programming interface'],
        examples: ['The extension calls the REST API over HTTPS.'],
      }],
    },
    opnsense: {
      senses: [{
        label: 'Firewall & routing platform',
        definition: 'Open-source FreeBSD-based firewall and routing software platform.',
        partOfSpeech: 'Proper noun',
        category: 'brand',
        formality: 'technical',
        language: 'English',
        relatedWords: ['firewall', 'router', 'pfSense'],
        usageContexts: ['Networking', 'IT administration', 'technical writing'],
        synonyms: [],
        examples: ['We configured VLAN routing on OPNsense.'],
      }],
    },
    github: {
      senses: [{
        label: 'Code hosting platform',
        definition: 'Web-based Git repository hosting and software collaboration platform.',
        partOfSpeech: 'Proper noun',
        category: 'brand',
        formality: 'neutral',
        language: 'English',
        relatedWords: ['Git', 'repository', 'pull request'],
        usageContexts: ['Software development', 'technical writing'],
        synonyms: [],
        examples: ['Push the backup branch to GitHub.'],
      }],
    },
    bank: {
      senses: [
        {
          label: 'Financial institution',
          definition: 'A financial institution licensed to hold deposits, make loans, and manage money.',
          partOfSpeech: 'Noun',
          category: 'custom',
          formality: 'neutral',
          language: 'English',
          relatedWords: ['account', 'finance', 'credit union'],
          usageContexts: ['Finance', 'business', 'everyday writing'],
          synonyms: ['financial institution', 'lender'],
          examples: ['I need to visit the bank before it closes.'],
        },
        {
          label: 'Land beside a river',
          definition: 'The sloping land or ground alongside a river, stream, or lake.',
          partOfSpeech: 'Noun',
          category: 'custom',
          formality: 'neutral',
          language: 'English',
          relatedWords: ['river', 'shore', 'embankment'],
          usageContexts: ['Nature', 'geography', 'descriptive writing'],
          synonyms: ['riverbank', 'shore', 'edge'],
          examples: ['We sat on the grassy bank of the river.'],
        },
      ],
    },
    spring: {
      senses: [
        {
          label: 'Season after winter',
          definition: 'The season between winter and summer when temperatures warm and plants bloom.',
          partOfSpeech: 'Noun',
          category: 'custom',
          formality: 'neutral',
          language: 'English',
          relatedWords: ['summer', 'autumn', 'winter'],
          usageContexts: ['Everyday writing', 'weather'],
          synonyms: ['springtime'],
          examples: ['Flowers bloom early in spring.'],
        },
        {
          label: 'Coiled mechanical device',
          definition: 'An elastic coiled metal device that stores mechanical energy and returns to shape.',
          partOfSpeech: 'Noun',
          category: 'technical',
          formality: 'neutral',
          language: 'English',
          relatedWords: ['coil', 'tension', 'suspension'],
          usageContexts: ['Engineering', 'mechanics'],
          synonyms: ['coil'],
          examples: ['The mattress has a broken spring.'],
        },
      ],
    },
    fyi: {
      senses: [{
        label: 'For your information',
        definition: 'Abbreviation for "for your information", used when sharing a helpful update.',
        partOfSpeech: 'Abbreviation',
        category: 'abbreviation',
        formality: 'neutral',
        language: 'English',
        relatedWords: ['for your information'],
        usageContexts: ['Workplace chat', 'emails', 'messaging'],
        synonyms: ['heads-up'],
        examples: ['FYI, the release notes are ready for review.'],
      }],
    },
    asap: {
      senses: [{
        label: 'As soon as possible',
        definition: 'Acronym for "as soon as possible", indicating urgency.',
        partOfSpeech: 'Acronym',
        category: 'acronym',
        formality: 'informal',
        language: 'English',
        relatedWords: ['as soon as possible', 'urgently'],
        usageContexts: ['Workplace chat', 'messaging'],
        synonyms: ['promptly', 'urgently'],
        examples: ['Please send the updated file ASAP.'],
      }],
    },
    idk: {
      senses: [{
        label: 'I do not know',
        definition: 'Informal abbreviation for "I do not know".',
        partOfSpeech: 'Abbreviation',
        category: 'abbreviation',
        formality: 'informal',
        language: 'English',
        relatedWords: ['I do not know'],
        usageContexts: ['Messaging', 'social media'],
        synonyms: ['unsure'],
        examples: ['IDK what time the movie starts.'],
      }],
    },
    tbh: {
      senses: [{
        label: 'To be honest',
        definition: 'Informal abbreviation for "to be honest".',
        partOfSpeech: 'Abbreviation',
        category: 'abbreviation',
        formality: 'informal',
        language: 'English',
        relatedWords: ['to be honest'],
        usageContexts: ['Messaging', 'casual conversation'],
        synonyms: ['frankly', 'honestly'],
        examples: ['TBH, I prefer the simpler layout.'],
      }],
    },
  };

  function lookupBuiltinWord(word, contextHint = '') {
    const raw = String(word || '').trim();
    if (!raw) return { found: false, sourceType: 'builtin', senses: [] };
    const key = raw.toLowerCase();
    const hit = BUILTIN_LEXICON[key];
    if (!hit || !Array.isArray(hit.senses) || !hit.senses.length) {
      return { found: false, sourceType: 'builtin', senses: [] };
    }
    const senses = hit.senses.map((s) => ({
      ...s,
      word: raw,
      sourceType: 'builtin',
      sourceReference: 'Built-in offline dictionary (WriteRight)',
    }));
    // If user gave a context hint (e.g. "river" for "bank"), rank matching sense first
    const hint = String(contextHint || '').trim().toLowerCase();
    if (hint && senses.length > 1) {
      senses.sort((a, b) => {
        const aScore = `${a.label} ${a.definition} ${(a.usageContexts || []).join(' ')}`.toLowerCase().includes(hint) ? 1 : 0;
        const bScore = `${b.label} ${b.definition} ${(b.usageContexts || []).join(' ')}`.toLowerCase().includes(hint) ? 1 : 0;
        return bScore - aScore;
      });
    }
    return {
      found: true,
      sourceType: 'builtin',
      sourceLabel: 'Built-in offline dictionary',
      ambiguous: senses.length > 1,
      senses,
    };
  }

  function parseOnlineDictionaryResponse(word, data) {
    if (!Array.isArray(data) || !data.length) {
      return { found: false, sourceType: 'online', senses: [] };
    }
    const senses = [];
    for (const entry of data) {
      const meanings = Array.isArray(entry && entry.meanings) ? entry.meanings : [];
      for (const m of meanings) {
        const pos = typeof m.partOfSpeech === 'string' ? m.partOfSpeech : '';
        const defs = Array.isArray(m.definitions) ? m.definitions : [];
        const meaningSyns = Array.isArray(m.synonyms) ? m.synonyms : [];
        for (const d of defs.slice(0, 2)) {
          if (!d || typeof d.definition !== 'string' || !d.definition.trim()) continue;
          const syns = [...new Set([...(Array.isArray(d.synonyms) ? d.synonyms : []), ...meaningSyns])].slice(0, 5);
          senses.push({
            label: `${pos ? pos + ': ' : ''}${d.definition.slice(0, 48)}${d.definition.length > 48 ? '…' : ''}`,
            word,
            definition: d.definition.trim(),
            partOfSpeech: pos,
            category: 'custom',
            formality: 'neutral',
            language: 'English',
            relatedWords: [],
            usageContexts: [],
            synonyms: syns,
            examples: typeof d.example === 'string' && d.example.trim() ? [d.example.trim()] : [],
            sourceType: 'online',
            sourceReference: 'Online dictionary (dictionaryapi.dev)',
          });
          if (senses.length >= 5) break;
        }
        if (senses.length >= 5) break;
      }
      if (senses.length >= 5) break;
    }
    return {
      found: senses.length > 0,
      sourceType: 'online',
      sourceLabel: 'Online dictionary (dictionaryapi.dev)',
      ambiguous: senses.length > 1,
      senses,
    };
  }

  function parseAiEnrichmentResponse(word, rawText, providerMeta = {}) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { ok: false, error: 'AI returned an empty enrichment response.' };
    }
    // Strip optional ```json ... ``` fences
    const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx < 0 || endIdx <= startIdx) {
      return { ok: false, error: 'AI response did not contain valid JSON.' };
    }
    let obj;
    try {
      obj = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
    } catch {
      return { ok: false, error: 'Could not parse AI enrichment JSON.' };
    }
    if (!obj || typeof obj !== 'object' || typeof obj.definition !== 'string' || !obj.definition.trim()) {
      return { ok: false, error: 'AI response was missing a definition.' };
    }
    const provTag = [providerMeta.provider, providerMeta.model].filter(Boolean).join(' · ');
    const norm = normalizeEntry({
      word,
      definition: obj.definition,
      partOfSpeech: obj.partOfSpeech || '',
      language: obj.language || 'English',
      category: obj.category || 'custom',
      formality: obj.formality || 'neutral',
      relatedWords: obj.relatedWords || [],
      usageContexts: obj.usageContexts || [],
      synonyms: obj.synonyms || [],
      examples: obj.examples || [],
      notes: obj.notes || '',
      sourceReference: `AI-generated suggestion${provTag ? ` (${provTag})` : ''} — review before saving`,
    });
    if (!norm) return { ok: false, error: 'AI enrichment produced an invalid entry.' };
    return {
      ok: true,
      sourceType: 'ai',
      sourceLabel: `AI-generated suggestion${provTag ? ` (${provTag})` : ''}`,
      entry: norm,
    };
  }

  function toStringList(val) {
    if (Array.isArray(val)) {
      return val.map((x) => String(x || '').trim()).filter(Boolean);
    }
    if (typeof val === 'string' && val.trim()) {
      return val
        .split(/[,;\n]+/)
        .map((x) => x.trim())
        .filter(Boolean);
    }
    return [];
  }

  function normalizeEntry(raw) {
    const now = new Date().toISOString();
    if (typeof raw === 'string') {
      const w = raw.trim();
      if (!w) return null;
      return {
        word: w,
        definition: '',
        partOfSpeech: '',
        category: 'custom',
        language: 'English',
        relatedWords: [],
        usageContexts: [],
        formality: 'neutral',
        examples: [],
        synonyms: [],
        notes: '',
        sourceReference: '',
        createdAt: now,
        updatedAt: now,
      };
    }
    if (!raw || typeof raw !== 'object') return null;
    const word = typeof raw.word === 'string' ? raw.word.trim() : '';
    if (!word || word.length > 80) return null;
    const formality = VALID_FORMALITY.has(String(raw.formality || '').toLowerCase())
      ? String(raw.formality).toLowerCase()
      : 'neutral';
    const category = VALID_CATEGORIES.has(String(raw.category || '').toLowerCase())
      ? String(raw.category).toLowerCase()
      : 'custom';
    return {
      word,
      definition: typeof raw.definition === 'string' ? raw.definition.trim() : '',
      partOfSpeech: typeof raw.partOfSpeech === 'string' ? raw.partOfSpeech.trim() : '',
      category,
      language: typeof raw.language === 'string' && raw.language.trim() ? raw.language.trim() : 'English',
      relatedWords: toStringList(raw.relatedWords),
      usageContexts: toStringList(raw.usageContexts),
      formality,
      examples: Array.isArray(raw.examples)
        ? raw.examples.map((x) => String(x || '').trim()).filter(Boolean)
        : (typeof raw.examples === 'string' && raw.examples.trim()
            ? raw.examples.split(/\r?\n+/).map((x) => x.trim()).filter(Boolean)
            : []),
      synonyms: toStringList(raw.synonyms),
      notes: typeof raw.notes === 'string' ? raw.notes.trim() : '',
      sourceReference: typeof raw.sourceReference === 'string' ? raw.sourceReference.trim() : '',
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
    };
  }

  function mergeLegacyAndRichEntries(legacyWords = [], richEntries = []) {
    const byKey = new Map();
    if (Array.isArray(richEntries)) {
      for (const item of richEntries) {
        const norm = normalizeEntry(item);
        if (!norm) continue;
        byKey.set(norm.word.toLowerCase(), norm);
      }
    }
    if (Array.isArray(legacyWords)) {
      for (const w of legacyWords) {
        const norm = normalizeEntry(w);
        if (!norm) continue;
        const key = norm.word.toLowerCase();
        if (!byKey.has(key)) byKey.set(key, norm);
      }
    }
    return [...byKey.values()].sort((a, b) => a.word.localeCompare(b.word));
  }

  function addOrUpdateEntry(entries, input, { allowUpdate = true } = {}) {
    const list = Array.isArray(entries) ? [...entries] : [];
    const norm = normalizeEntry(input);
    if (!norm) return { ok: false, reason: 'invalid_word', entries: list };
    const key = norm.word.toLowerCase();
    const idx = list.findIndex((e) => e && e.word && e.word.toLowerCase() === key);
    if (idx >= 0) {
      if (!allowUpdate) {
        return { ok: false, reason: 'duplicate', entries: list, existing: list[idx] };
      }
      const prev = list[idx];
      const updated = {
        ...prev,
        ...norm,
        createdAt: prev.createdAt || norm.createdAt,
        updatedAt: new Date().toISOString(),
      };
      list[idx] = updated;
      return { ok: true, action: 'updated', entry: updated, entries: list };
    }
    list.push(norm);
    list.sort((a, b) => a.word.localeCompare(b.word));
    return { ok: true, action: 'added', entry: norm, entries: list };
  }

  function hasDetails(entry) {
    if (!entry || typeof entry !== 'object') return false;
    return !!(
      (entry.definition && entry.definition.trim()) ||
      (entry.partOfSpeech && entry.partOfSpeech.trim()) ||
      (entry.notes && entry.notes.trim()) ||
      (entry.sourceReference && entry.sourceReference.trim()) ||
      (Array.isArray(entry.relatedWords) && entry.relatedWords.length) ||
      (Array.isArray(entry.usageContexts) && entry.usageContexts.length) ||
      (Array.isArray(entry.examples) && entry.examples.length) ||
      (Array.isArray(entry.synonyms) && entry.synonyms.length) ||
      (entry.formality && entry.formality !== 'neutral') ||
      (entry.category && entry.category !== 'custom')
    );
  }

  function updateExistingEntry(entries, originalWord, updates) {
    const list = Array.isArray(entries) ? [...entries] : [];
    const origKey = String(originalWord || '').trim().toLowerCase();
    const idx = list.findIndex((e) => e && e.word && e.word.toLowerCase() === origKey);
    if (idx < 0) return { ok: false, reason: 'not_found', entries: list };

    const prev = list[idx];
    const nextWord = updates && typeof updates.word === 'string' && updates.word.trim()
      ? updates.word.trim()
      : prev.word;
    const nextKey = nextWord.toLowerCase();

    // Prevent accidental collision if explicitly renaming to another existing entry
    if (nextKey !== origKey && list.some((e, i) => i !== idx && e && e.word && e.word.toLowerCase() === nextKey)) {
      return { ok: false, reason: 'duplicate', entries: list };
    }

    const norm = normalizeEntry({ ...prev, ...updates, word: nextWord });
    if (!norm) return { ok: false, reason: 'invalid_word', entries: list };

    const updated = {
      ...norm,
      createdAt: prev.createdAt || norm.createdAt,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    list.sort((a, b) => a.word.localeCompare(b.word));
    return { ok: true, action: 'updated', entry: updated, entries: list };
  }

  function deleteEntry(entries, word) {
    const list = Array.isArray(entries) ? entries : [];
    const key = String(word || '').trim().toLowerCase();
    const next = list.filter((e) => !e || !e.word || e.word.toLowerCase() !== key);
    return { ok: next.length < list.length, entries: next };
  }

  function searchEntries(entries, query) {
    const list = Array.isArray(entries) ? entries : [];
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [...list];
    return list.filter((e) => {
      if (!e) return false;
      const haystack = [
        e.word,
        e.definition,
        e.partOfSpeech,
        e.category,
        e.language,
        e.formality,
        e.notes,
        e.sourceReference,
        ...(e.relatedWords || []),
        ...(e.usageContexts || []),
        ...(e.synonyms || []),
        ...(e.examples || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  function extractWordList(entries) {
    if (!Array.isArray(entries)) return [];
    const out = [];
    const seen = new Set();
    for (const item of entries) {
      const w = typeof item === 'string' ? item.trim() : (item && typeof item.word === 'string' ? item.word.trim() : '');
      if (!w) continue;
      const k = w.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(w);
    }
    return out;
  }

  function exportDictionaryJson(entries) {
    const clean = (Array.isArray(entries) ? entries : []).map(normalizeEntry).filter(Boolean);
    return JSON.stringify(
      {
        schema: 'writeright-personal-dictionary',
        version: 1,
        exportedAt: new Date().toISOString(),
        entries: clean,
      },
      null,
      2
    );
  }

  function importDictionaryJson(existingEntries, jsonStr, mode = 'merge') {
    const current = (Array.isArray(existingEntries) ? existingEntries : []).map(normalizeEntry).filter(Boolean);
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      return { ok: false, error: 'Invalid JSON file.', entries: current };
    }
    const rawList = Array.isArray(parsed)
      ? parsed
      : (parsed && Array.isArray(parsed.entries) ? parsed.entries : null);
    if (!rawList) {
      return { ok: false, error: 'JSON must contain an "entries" array.', entries: current };
    }
    const validIncoming = [];
    let skipped = 0;
    for (const item of rawList) {
      const norm = normalizeEntry(item);
      if (norm) validIncoming.push(norm);
      else skipped++;
    }
    if (!validIncoming.length) {
      return { ok: false, error: 'No valid dictionary entries found in import.', entries: current };
    }

    if (mode === 'replace') {
      const deduped = mergeLegacyAndRichEntries([], validIncoming);
      return {
        ok: true,
        mode: 'replace',
        added: deduped.length,
        duplicates: validIncoming.length - deduped.length,
        skipped,
        entries: deduped,
      };
    }

    // Merge mode: preserve existing entries, detect duplicates
    const existingKeys = new Set(current.map((e) => e.word.toLowerCase()));
    let added = 0;
    let duplicates = 0;
    const merged = [...current];
    for (const entry of validIncoming) {
      const k = entry.word.toLowerCase();
      if (existingKeys.has(k)) {
        duplicates++;
      } else {
        existingKeys.add(k);
        merged.push(entry);
        added++;
      }
    }
    merged.sort((a, b) => a.word.localeCompare(b.word));
    return {
      ok: true,
      mode: 'merge',
      added,
      duplicates,
      skipped,
      entries: merged,
    };
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Context-aware delivery check: flags informal dictionary words ONLY in clearly formal writing
  // without marking them as misspelled and without auto-replacing them in Accept All.
  function detectDictionaryContextIssues(text, entries) {
    if (typeof text !== 'string' || !text.trim() || !Array.isArray(entries) || !entries.length) return [];
    const isFormalDocument = FORMAL_CONTEXT_RE.test(text);
    if (!isFormalDocument) return [];

    const results = [];
    for (const raw of entries) {
      const entry = normalizeEntry(raw);
      if (!entry || entry.formality !== 'informal') continue;
      const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRegex(entry.word)}(?![A-Za-z0-9_])`, 'gi');
      let m;
      while ((m = re.exec(text)) !== null) {
        const matched = m[0];
        const ctxNote = entry.usageContexts.length
          ? ` Typically used in: ${entry.usageContexts.join(', ')}.`
          : '';
        const related = entry.relatedWords.length ? entry.relatedWords[0] : '';
        const replacements = related ? [related] : [];
        results.push({
          offset: m.index,
          length: matched.length,
          errorText: matched,
          replacements,
          title: 'Informal word in formal context',
          message: `"${matched}" is saved in your Personal Dictionary as informal${entry.definition ? ` (${entry.definition})` : ''} and may not fit a formal message.${ctxNote}`,
          ruleId: 'WR_DICT_INFORMAL_IN_FORMAL',
          category: 'delivery',
          issueType: 'register',
          isSpelling: false,
          scope: 'word',
          confidence: 'medium',
          ambiguous: true, // Never auto-replace informal words during Accept All
          source: 'local',
        });
      }
    }
    return results;
  }

  const api = {
    VALID_FORMALITY,
    VALID_CATEGORIES,
    normalizeEntry,
    mergeLegacyAndRichEntries,
    hasDetails,
    addOrUpdateEntry,
    updateExistingEntry,
    deleteEntry,
    searchEntries,
    extractWordList,
    exportDictionaryJson,
    importDictionaryJson,
    detectDictionaryContextIssues,
    lookupBuiltinWord,
    parseOnlineDictionaryResponse,
    parseAiEnrichmentResponse,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightDictionary = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
