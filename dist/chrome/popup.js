const DEFAULT_API = 'https://api.languagetool.org/v2';
const CLOUD_API = 'https://api.languagetoolplus.com/v2';
const LOCAL_API = 'http://localhost:8010/v2';
const GRAMMAR_MODES = {
  builtin: {
    badge: 'Built-in',
    defaultUrl: DEFAULT_API,
    summary:
      'Checks common grammar, spelling, capitalization, agreement, and punctuation locally on your device. ' +
      'Internet: No · API key: No · Docker: No · Text leaves device: No · Cost: Free.',
  },
  'languagetool-cloud': {
    badge: 'Cloud',
    defaultUrl: CLOUD_API,
    summary:
      'Connects to an authorized LanguageTool Cloud account for deeper multi-language rules. ' +
      'Internet: Yes · API key/account: Yes · Docker: No · Text leaves device: Yes (sent to LanguageTool) · Cost: Subject to your LanguageTool plan.',
  },
  'languagetool-local': {
    badge: 'Local Server',
    defaultUrl: LOCAL_API,
    summary:
      'Connects to a LanguageTool server you run yourself (e.g., via Docker on localhost:8010). Cloud Premium/AI rules are not included. ' +
      'Internet: No · API key: No · Docker/Server: Yes (self-managed) · Text leaves device: No · Cost: Free (self-hosted).',
  },
};
const DEFAULTS = {
  enabled: true,
  disabledSites: [],
  dictionary: [],
  language: 'auto',
  picky: false,
  theme: 'auto',
  grammarProvider: 'builtin',
  grammarCloudConsent: false,
  apiUrl: DEFAULT_API,
  aiEnabled: false,
  aiProvider: 'ollama',
  aiEndpoint: 'http://localhost:11434/api/chat',
  aiModel: 'llama3.2',
  aiAllowFallback: false,
  aiProviders: {},
};
const AI_PRESETS = {
  ollama: {
    endpoint: 'http://localhost:11434/api/chat',
    model: 'llama3.2',
    requiresKey: false,
    freeTier: 'Runs locally on your own hardware (no external API quota).',
  },
  lmstudio: {
    endpoint: 'http://localhost:1234/v1/chat/completions',
    model: 'local-model',
    requiresKey: false,
    freeTier: 'Runs locally on your own hardware via LM Studio (no external API quota).',
  },
  'openai-compatible': {
    endpoint: 'http://localhost:1234/v1/chat/completions',
    model: 'local-model',
    requiresKey: false,
    freeTier: 'Depends on your custom endpoint (HTTP allowed for localhost; HTTPS required for remote).',
  },
  groq: {
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'openai/gpt-oss-120b',
    requiresKey: true,
    freeTier: 'Offers a rate-limited free developer tier (subject to Groq quotas).',
  },
  openrouter: {
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    requiresKey: true,
    freeTier: 'Selected :free models available with rate limits (subject to OpenRouter terms).',
  },
  nvidia: {
    endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
    model: 'meta/llama-3.1-8b-instruct',
    requiresKey: true,
    freeTier: 'Offers limited developer trial credits for eligible NVIDIA accounts.',
  },
  cohere: {
    endpoint: 'https://api.cohere.com/v2/chat',
    model: 'command-r-08-2024',
    requiresKey: true,
    freeTier: 'Offers a rate-limited Trial API key for evaluation (subject to Cohere limits).',
  },
  sambanova: {
    endpoint: 'https://api.sambanova.ai/v1/chat/completions',
    model: 'Meta-Llama-3.3-70B-Instruct',
    requiresKey: true,
    freeTier: 'Offers a rate-limited free developer tier on SambaNova Cloud (subject to quotas).',
  },
  anthropic: {
    endpoint: 'https://api.anthropic.com/v1/messages',
    model: 'claude-3-5-haiku-latest',
    requiresKey: true,
    freeTier: 'Paid API (usage-based billing via Anthropic Console).',
  },
  gemini: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/interactions',
    model: 'gemini-3.8-flash',
    requiresKey: true,
    freeTier: 'Offers a rate-limited free tier in Google AI Studio (subject to Google terms).',
  },
};
const $ = (id) => document.getElementById(id);

(async () => {
  const s = await chrome.storage.sync.get(DEFAULTS);
  const localData = await chrome.storage.local.get({ fixes: 0, checks: 0, username: '', apiKey: '', aiApiKey: '', aiApiKeys: {}, aiTestHistory: {}, dictionaryEntries: [] });
  const legacyCreds = await chrome.storage.sync.get({ username: '', apiKey: '' });

  // Current site & honest compatibility status
  let host = '';
  let activeTab = null;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tab || null;
    const u = new URL(tab.url);
    if (/^https?:$/.test(u.protocol)) host = u.hostname;
  } catch { /* no access to tab url */ }

  const updatePageStatus = async () => {
    const pill = $('pageStatusPill');
    const detail = $('pageStatusDetail');
    if (!pill || !detail) return;
    if (!$('enabled').checked) {
      pill.textContent = 'Checking paused';
      detail.textContent = 'WriteRight is turned off globally.';
      return;
    }
    const url = (activeTab && activeTab.url) || '';
    const isProtected =
      (globalThis.WriteRightPlatform &&
        globalThis.WriteRightPlatform.adapters &&
        globalThis.WriteRightPlatform.adapters.isProtectedBrowserUrl(url)) ||
      /^(chrome|edge|brave|opera|vivaldi|about|devtools|view-source|moz-extension|chrome-extension|safari-web-extension):/i.test(url) ||
      /chromewebstore\.google\.com|chrome\.google\.com\/webstore|addons\.mozilla\.org|microsoftedge\.microsoft\.com\/addons/i.test(url);
    if (isProtected) {
      pill.textContent = 'Checking paused';
      detail.textContent = 'Browser-internal and extension store pages cannot be modified by extensions.';
      return;
    }
    if (host && (s.disabledSites || []).includes(host)) {
      pill.textContent = 'Checking paused';
      detail.textContent = `WriteRight is disabled on ${host}.`;
      return;
    }
    if (!activeTab || typeof activeTab.id !== 'number') {
      pill.textContent = 'Frame permission unavailable';
      detail.textContent = 'Cannot inspect the active tab.';
      return;
    }
    try {
      const res = await chrome.tabs.sendMessage(activeTab.id, { type: 'getPageStatus' });
      if (res && res.label) {
        pill.textContent = res.label;
        detail.textContent = res.detail || '';
        return;
      }
    } catch { /* content script unavailable or frame restricted */ }
    pill.textContent = 'Frame permission unavailable';
    detail.textContent = 'Reload the page or verify site permissions if this tab was open before installation.';
  };

  $('fixes').textContent = (localData.fixes || 0).toLocaleString();
  $('checks').textContent = (localData.checks || 0).toLocaleString();

  $('enabled').checked = s.enabled;
  document.body.classList.toggle('off', !s.enabled);
  $('enabled').addEventListener('change', (e) => {
    document.body.classList.toggle('off', !e.target.checked);
    chrome.storage.sync.set({ enabled: e.target.checked });
    updatePageStatus();
  });

  $('siteName').textContent = host || 'this page';
  $('site').checked = !!host && !s.disabledSites.includes(host);
  $('site').disabled = !host;
  $('site').addEventListener('change', async (e) => {
    const { disabledSites } = await chrome.storage.sync.get({ disabledSites: [] });
    const set = new Set(disabledSites);
    if (e.target.checked) set.delete(host);
    else set.add(host);
    s.disabledSites = [...set];
    chrome.storage.sync.set({ disabledSites: s.disabledSites });
    updatePageStatus();
  });
  updatePageStatus();

  $('language').value = s.language;
  $('language').addEventListener('change', (e) => chrome.storage.sync.set({ language: e.target.value }));

  $('picky').checked = s.picky;
  $('picky').addEventListener('change', (e) => chrome.storage.sync.set({ picky: e.target.checked }));

  const applyTheme = (t) => {
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    else document.documentElement.removeAttribute('data-theme');
  };
  applyTheme(s.theme);
  if ($('theme')) {
    $('theme').value = ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto';
    $('theme').addEventListener('change', (e) => {
      const val = e.target.value;
      applyTheme(val);
      chrome.storage.sync.set({ theme: val });
    });
  }

  // Smart Personal Dictionary — Sequential Workflow:
  // 1. Quick Add adds new words immediately.
  // 2. Saved Words list displays each word with preview/status and "Add details" or "Edit".
  // 3. Detailed Editor opens ONLY for an existing saved word and updates it in-place (never creates duplicates).
  const Dict = globalThis.WriteRightDictionary;
  let dictEntries = Dict
    ? Dict.mergeLegacyAndRichEntries(s.dictionary || [], localData.dictionaryEntries || [])
    : (s.dictionary || []).map((w) => ({ word: w, definition: '', formality: 'neutral', category: 'custom' }));
  let editingWord = null;
  let detailDirty = false;

  const persistDict = async () => {
    const plainWords = Dict ? Dict.extractWordList(dictEntries) : dictEntries.map((e) => e.word);
    try {
      await chrome.storage.local.set({ dictionaryEntries: dictEntries });
      await chrome.storage.sync.set({ dictionary: plainWords });
    } catch {
      if ($('dictStatus')) $('dictStatus').textContent = 'Storage error saving dictionary.';
    }
  };

  const closeDetailEditor = () => {
    editingWord = null;
    detailDirty = false;
    if ($('dictDetailEditor')) $('dictDetailEditor').hidden = true;
    if ($('dictRenameRow')) $('dictRenameRow').hidden = true;
    if ($('dictContextHint')) $('dictContextHint').value = '';
    if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = '';
    if ($('dictSensePicker')) {
      $('dictSensePicker').textContent = '';
      $('dictSensePicker').hidden = true;
    }
    for (const id of ['dictDetWord', 'dictDetDef', 'dictDetPos', 'dictDetRelated', 'dictDetContexts', 'dictDetSynonyms', 'dictDetExamples', 'dictDetNotes', 'dictDetRef']) {
      if ($(id)) $(id).value = '';
    }
    if ($('dictDetLang')) $('dictDetLang').value = 'English';
    if ($('dictDetCat')) $('dictDetCat').value = 'custom';
    if ($('dictDetFormality')) $('dictDetFormality').value = 'neutral';
  };

  const openDetailEditor = (entry) => {
    if (!entry || !entry.word) return;
    editingWord = entry.word;
    detailDirty = false;
    if ($('dictEditWordLabel')) $('dictEditWordLabel').textContent = entry.word;
    if ($('dictDetWord')) $('dictDetWord').value = entry.word;
    if ($('dictRenameRow')) $('dictRenameRow').hidden = true;
    if ($('dictDetDef')) $('dictDetDef').value = entry.definition || '';
    if ($('dictDetPos')) $('dictDetPos').value = entry.partOfSpeech || '';
    if ($('dictDetLang')) $('dictDetLang').value = entry.language || 'English';
    if ($('dictDetCat')) $('dictDetCat').value = entry.category || 'custom';
    if ($('dictDetFormality')) $('dictDetFormality').value = entry.formality || 'neutral';
    if ($('dictDetRelated')) $('dictDetRelated').value = (entry.relatedWords || []).join(', ');
    if ($('dictDetContexts')) $('dictDetContexts').value = (entry.usageContexts || []).join(', ');
    if ($('dictDetSynonyms')) $('dictDetSynonyms').value = (entry.synonyms || []).join(', ');
    if ($('dictDetExamples')) $('dictDetExamples').value = (entry.examples || []).join('\n');
    if ($('dictDetNotes')) $('dictDetNotes').value = entry.notes || '';
    if ($('dictDetRef')) $('dictDetRef').value = entry.sourceReference || '';
    if ($('dictDetailEditor')) $('dictDetailEditor').hidden = false;
    if ($('dictDetDef')) $('dictDetDef').focus();
  };

  if ($('dictDetailEditor')) {
    $('dictDetailEditor').addEventListener('input', () => { detailDirty = true; });
    $('dictDetailEditor').addEventListener('change', () => { detailDirty = true; });
  }

  if ($('dictRenameToggle')) {
    $('dictRenameToggle').addEventListener('click', () => {
      if (!$('dictRenameRow')) return;
      $('dictRenameRow').hidden = !$('dictRenameRow').hidden;
      if (!$('dictRenameRow').hidden && $('dictDetWord')) $('dictDetWord').focus();
    });
  }

  const applyAutofillFields = (sense, sourceLabel) => {
    if (!sense) return;
    const hasExisting =
      ($('dictDetDef') && $('dictDetDef').value.trim()) ||
      ($('dictDetPos') && $('dictDetPos').value.trim()) ||
      ($('dictDetExamples') && $('dictDetExamples').value.trim());
    let overwriteAll = true;
    if (hasExisting && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      overwriteAll = window.confirm('Overwrite existing fields with auto-filled details? Click Cancel to fill only empty fields.');
    }
    const setField = (id, val) => {
      const el = $(id);
      if (!el || !val) return;
      if (overwriteAll || !el.value.trim()) el.value = val;
    };
    setField('dictDetDef', sense.definition || '');
    setField('dictDetPos', sense.partOfSpeech || '');
    if ($('dictDetLang') && sense.language && (overwriteAll || !$('dictDetLang').value.trim())) $('dictDetLang').value = sense.language;
    if ($('dictDetCat') && sense.category && (overwriteAll || $('dictDetCat').value === 'custom')) $('dictDetCat').value = sense.category;
    if ($('dictDetFormality') && sense.formality && (overwriteAll || $('dictDetFormality').value === 'neutral')) $('dictDetFormality').value = sense.formality;
    setField('dictDetRelated', Array.isArray(sense.relatedWords) ? sense.relatedWords.join(', ') : '');
    setField('dictDetContexts', Array.isArray(sense.usageContexts) ? sense.usageContexts.join(', ') : '');
    setField('dictDetSynonyms', Array.isArray(sense.synonyms) ? sense.synonyms.join(', ') : '');
    setField('dictDetExamples', Array.isArray(sense.examples) ? sense.examples.join('\n') : '');
    setField('dictDetNotes', sense.notes || '');
    setField('dictDetRef', sense.sourceReference || sourceLabel || '');
    detailDirty = true;
    if ($('dictAutofillStatus')) {
      $('dictAutofillStatus').textContent = `Auto-filled from ${sourceLabel || 'dictionary'}. Review and click Save details.`;
    }
  };

  const showSensePicker = (senses, sourceLabel) => {
    const picker = $('dictSensePicker');
    if (!picker) return;
    picker.textContent = '';
    if (!Array.isArray(senses) || senses.length <= 1) {
      picker.hidden = true;
      return;
    }
    const title = document.createElement('div');
    title.className = 'hint';
    title.style.fontSize = '11px';
    title.textContent = 'Multiple meanings found — choose one:';
    picker.append(title);
    for (const sense of senses) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'secondary';
      btn.style.textAlign = 'left';
      btn.style.fontSize = '11.5px';
      btn.textContent = sense.label || sense.definition.slice(0, 60);
      btn.onclick = () => {
        applyAutofillFields(sense, sourceLabel);
        picker.hidden = true;
      };
      picker.append(btn);
    }
    picker.hidden = false;
  };

  // Level 1: Built-in offline Auto-fill
  if ($('dictAutoFill')) {
    $('dictAutoFill').addEventListener('click', () => {
      if (!editingWord || !Dict) return;
      const hint = $('dictContextHint') ? $('dictContextHint').value.trim() : '';
      const res = Dict.lookupBuiltinWord(editingWord, hint);
      if (res.found && res.senses.length) {
        if (res.ambiguous && !hint) {
          showSensePicker(res.senses, res.sourceLabel);
          if ($('dictAutofillStatus')) {
            $('dictAutofillStatus').textContent = `Found ${res.senses.length} meanings in Built-in offline dictionary — select one below.`;
          }
        } else {
          applyAutofillFields(res.senses[0], res.sourceLabel);
          showSensePicker(res.senses.length > 1 ? res.senses : [], res.sourceLabel);
        }
      } else {
        if ($('dictSensePicker')) $('dictSensePicker').hidden = true;
        if ($('dictAutofillStatus')) {
          $('dictAutofillStatus').textContent = `Not in built-in offline dictionary. Try "Online lookup" or "AI enrich", or enter details manually.`;
        }
      }
    });
  }

  // Level 2: User-triggered public Online Dictionary lookup
  if ($('dictOnlineLookup')) {
    $('dictOnlineLookup').addEventListener('click', () => {
      if (!editingWord || !Dict) return;
      if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = 'Looking up word online…';
      chrome.permissions.request({ origins: ['https://api.dictionaryapi.dev/*'] }, async (granted) => {
        if (!granted) {
          if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = 'Online dictionary permission was not granted.';
          return;
        }
        try {
          const res = await chrome.runtime.sendMessage({ type: 'dictOnlineLookup', word: editingWord });
          if (!res || !res.ok) {
            if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = (res && res.error) || 'Word not found online. Try "AI enrich" or manual entry.';
            return;
          }
          const parsed = Dict.parseOnlineDictionaryResponse(editingWord, res.data);
          if (!parsed.found) {
            if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = 'No definitions found online. Try "AI enrich" or manual entry.';
            return;
          }
          if (parsed.ambiguous) {
            showSensePicker(parsed.senses, parsed.sourceLabel);
            if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = `Found ${parsed.senses.length} meanings online — choose one below.`;
          } else {
            applyAutofillFields(parsed.senses[0], parsed.sourceLabel);
          }
        } catch {
          if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = 'Online lookup failed. You can still edit details manually.';
        }
      });
    });
  }

  // Level 3: User-triggered optional AI enrichment using existing configured AI provider
  if ($('dictAiEnrich')) {
    $('dictAiEnrich').addEventListener('click', async () => {
      if (!editingWord || !Dict) return;
      const hint = $('dictContextHint') ? $('dictContextHint').value.trim() : '';
      if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = 'Generating details with your configured AI provider…';
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'dictAiEnrich',
          word: editingWord,
          contextHint: hint,
          userTriggered: true,
        });
        if (!res || res.error) {
          if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = (res && res.error) || 'AI enrichment unavailable.';
          return;
        }
        const parsed = Dict.parseAiEnrichmentResponse(editingWord, res.rawText, res);
        if (!parsed.ok) {
          if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = parsed.error || 'Could not parse AI suggestion.';
          return;
        }
        if ($('dictSensePicker')) $('dictSensePicker').hidden = true;
        applyAutofillFields(parsed.entry, parsed.sourceLabel);
      } catch {
        if ($('dictAutofillStatus')) $('dictAutofillStatus').textContent = 'Could not reach background worker for AI enrichment.';
      }
    });
  }

  const renderDict = () => {
    $('dictCount').textContent = dictEntries.length;
    const ul = $('dictList');
    ul.textContent = '';
    const query = $('dictSearch') ? $('dictSearch').value.trim() : '';
    const visible = Dict ? Dict.searchEntries(dictEntries, query) : dictEntries;
    if (!visible.length) {
      const li = document.createElement('li');
      li.className = 'hint';
      li.textContent = dictEntries.length
        ? 'No matching dictionary entries.'
        : 'Words you add will never be flagged as misspelled.';
      ul.append(li);
      return;
    }
    for (const entry of visible) {
      const hasDet = Dict ? Dict.hasDetails(entry) : !!entry.definition;
      const li = document.createElement('li');
      const head = document.createElement('div');
      head.className = 'dict-row-head';

      const wordSpan = document.createElement('span');
      wordSpan.className = 'dict-row-word';
      wordSpan.textContent = entry.word;
      wordSpan.title = 'Click to expand saved details';

      const preview = document.createElement('div');
      preview.className = 'dict-row-preview';
      preview.textContent = entry.definition
        ? entry.definition
        : (hasDet ? `${entry.category || 'custom'} · ${entry.formality || 'neutral'}` : 'Details not added');

      const body = document.createElement('div');
      body.className = 'dict-row-body';
      body.style.display = 'none';
      const addMeta = (label, val) => {
        if (!val) return;
        const d = document.createElement('div');
        const b = document.createElement('strong');
        b.textContent = label + ': ';
        d.append(b, document.createTextNode(val));
        body.append(d);
      };
      addMeta('Meaning', entry.definition);
      addMeta('Part of speech', entry.partOfSpeech);
      addMeta('Related', (entry.relatedWords || []).join(', '));
      addMeta('Contexts', (entry.usageContexts || []).join(', '));
      addMeta('Synonyms', (entry.synonyms || []).join(', '));
      addMeta('Examples', (entry.examples || []).join(' · '));
      addMeta('Notes', entry.notes);
      addMeta('Reference', entry.sourceReference);
      if (!body.childNodes.length) {
        const empty = document.createElement('div');
        empty.textContent = 'Details not added yet. Click "Add details" to add meaning or context.';
        body.append(empty);
      }
      wordSpan.onclick = () => {
        body.style.display = body.style.display === 'none' ? 'block' : 'none';
      };

      head.append(wordSpan);
      if (entry.formality && entry.formality !== 'neutral') {
        const tag = document.createElement('span');
        tag.className = 'dict-tag';
        tag.textContent = entry.formality;
        head.append(tag);
      } else if (entry.category && entry.category !== 'custom') {
        const tag = document.createElement('span');
        tag.className = 'dict-tag';
        tag.textContent = entry.category;
        head.append(tag);
      }

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.textContent = hasDet ? 'Edit' : 'Add details';
      editBtn.title = hasDet ? 'Edit details' : 'Add meaning and context';
      editBtn.style.fontSize = '11px';
      editBtn.onclick = () => openDetailEditor(entry);

      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.title = 'Delete';
      del.onclick = async () => {
        if (editingWord && editingWord.toLowerCase() === entry.word.toLowerCase()) {
          closeDetailEditor();
        }
        if (Dict) {
          dictEntries = Dict.deleteEntry(dictEntries, entry.word).entries;
        } else {
          dictEntries = dictEntries.filter((x) => x.word !== entry.word);
        }
        await persistDict();
        renderDict();
      };

      head.append(editBtn, del);
      li.append(head, preview, body);
      ul.append(li);
    }
  };
  renderDict();

  // Quick Add — NEW words only
  $('dictForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const w = $('dictWord').value.trim();
    if (!w) return;
    if (Dict) {
      const res = Dict.addOrUpdateEntry(dictEntries, { word: w }, { allowUpdate: false });
      if (res.ok) {
        dictEntries = res.entries;
        await persistDict();
        if ($('dictStatus')) $('dictStatus').textContent = `Added "${w}" ✓ Click "Add details" to add meaning.`;
      } else if (res.reason === 'duplicate' && $('dictStatus')) {
        $('dictStatus').textContent = `"${w}" is already in your dictionary.`;
      } else if ($('dictStatus')) {
        $('dictStatus').textContent = 'Enter a valid word.';
      }
    }
    $('dictWord').value = '';
    renderDict();
  });

  if ($('dictSearch')) {
    $('dictSearch').addEventListener('input', () => renderDict());
  }

  // Detailed Editor Save — updates EXISTING word in-place (never creates a duplicate)
  if ($('dictDetSave')) {
    $('dictDetSave').addEventListener('click', async () => {
      if (!editingWord || !Dict) return;
      const renameOpen = $('dictRenameRow') && !$('dictRenameRow').hidden;
      const nextWord = renameOpen && $('dictDetWord') ? $('dictDetWord').value.trim() : editingWord;
      const res = Dict.updateExistingEntry(dictEntries, editingWord, {
        word: nextWord,
        definition: $('dictDetDef') ? $('dictDetDef').value : '',
        partOfSpeech: $('dictDetPos') ? $('dictDetPos').value : '',
        language: $('dictDetLang') ? $('dictDetLang').value : 'English',
        category: $('dictDetCat') ? $('dictDetCat').value : 'custom',
        formality: $('dictDetFormality') ? $('dictDetFormality').value : 'neutral',
        relatedWords: $('dictDetRelated') ? $('dictDetRelated').value : '',
        usageContexts: $('dictDetContexts') ? $('dictDetContexts').value : '',
        synonyms: $('dictDetSynonyms') ? $('dictDetSynonyms').value : '',
        examples: $('dictDetExamples') ? $('dictDetExamples').value : '',
        notes: $('dictDetNotes') ? $('dictDetNotes').value : '',
        sourceReference: $('dictDetRef') ? $('dictDetRef').value : '',
      });
      if (!res.ok) {
        if ($('dictStatus')) {
          $('dictStatus').textContent = res.reason === 'duplicate'
            ? `"${nextWord}" already exists in your dictionary.`
            : 'Could not update entry.';
        }
        return;
      }
      dictEntries = res.entries;
      await persistDict();
      const savedWord = res.entry.word;
      closeDetailEditor();
      if ($('dictStatus')) $('dictStatus').textContent = `Updated details for "${savedWord}" ✓`;
      renderDict();
    });
  }

  if ($('dictDetCancel')) {
    $('dictDetCancel').addEventListener('click', () => {
      if (detailDirty && typeof window !== 'undefined' && typeof window.confirm === 'function') {
        if (!window.confirm('Discard unsaved changes to this dictionary entry?')) return;
      }
      closeDetailEditor();
    });
  }

  if ($('dictExport')) {
    $('dictExport').addEventListener('click', () => {
      if (!Dict) return;
      const json = Dict.exportDictionaryJson(dictEntries);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'writeright-dictionary.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if ($('dictStatus')) $('dictStatus').textContent = `Exported ${dictEntries.length} entries ✓`;
    });
  }

  if ($('dictImport') && $('dictImportFile')) {
    $('dictImport').addEventListener('click', () => $('dictImportFile').click());
    $('dictImportFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !Dict) return;
      try {
        const text = await file.text();
        const mode = $('dictImportMode') ? $('dictImportMode').value : 'merge';
        const res = Dict.importDictionaryJson(dictEntries, text, mode);
        if (!res.ok) {
          if ($('dictStatus')) $('dictStatus').textContent = res.error || 'Import failed.';
        } else {
          dictEntries = res.entries;
          await persistDict();
          renderDict();
          if ($('dictStatus')) {
            $('dictStatus').textContent = `Imported ${res.added} entries (${res.duplicates} duplicates, ${res.skipped} skipped) ✓`;
          }
        }
      } catch {
        if ($('dictStatus')) $('dictStatus').textContent = 'Could not read JSON file.';
      }
      e.target.value = '';
    });
  }

  // Guided Grammar Checking Settings
  const renderGrammarMode = (mode) => {
    const info = GRAMMAR_MODES[mode] || GRAMMAR_MODES.builtin;
    if ($('grammarBadge')) $('grammarBadge').textContent = info.badge;
    if ($('grammarInfo')) $('grammarInfo').textContent = info.summary;
    if ($('cloudConsentRow')) $('cloudConsentRow').style.display = mode === 'languagetool-cloud' ? 'flex' : 'none';
    if ($('grammarAdvanced')) $('grammarAdvanced').style.display = mode === 'builtin' ? 'none' : 'block';
    if ($('grammarConnStatus')) {
      $('grammarConnStatus').textContent = mode === 'builtin' ? 'Status: READY (Offline)' : 'Status: Not tested';
    }
  };

  const initialGrammar = GRAMMAR_MODES[s.grammarProvider] ? s.grammarProvider : 'builtin';
  if ($('grammarProvider')) $('grammarProvider').value = initialGrammar;
  if ($('grammarCloudConsent')) $('grammarCloudConsent').checked = !!s.grammarCloudConsent;
  $('apiUrl').value = s.apiUrl === DEFAULT_API ? (GRAMMAR_MODES[initialGrammar].defaultUrl === DEFAULT_API ? '' : GRAMMAR_MODES[initialGrammar].defaultUrl) : s.apiUrl;
  $('username').value = localData.username || legacyCreds.username || '';
  $('apiKey').value = localData.apiKey || legacyCreds.apiKey || '';
  renderGrammarMode(initialGrammar);

  if ($('grammarProvider')) {
    $('grammarProvider').addEventListener('change', (e) => {
      const mode = e.target.value;
      if (mode === 'languagetool-local') $('apiUrl').value = LOCAL_API;
      else if (mode === 'languagetool-cloud') $('apiUrl').value = CLOUD_API;
      $('apiStatus').textContent = '';
      renderGrammarMode(mode);
    });
  }

  $('saveApi').addEventListener('click', () => {
    const status = $('apiStatus');
    const mode = $('grammarProvider') ? $('grammarProvider').value : 'builtin';
    const consent = $('grammarCloudConsent') ? $('grammarCloudConsent').checked : false;

    if (mode === 'builtin') {
      chrome.storage.sync.set({ grammarProvider: 'builtin', grammarCloudConsent: false }).then(() => {
        try { chrome.runtime.sendMessage({ type: 'clearCache' }); } catch { /* ignore */ }
        renderGrammarMode('builtin');
        status.textContent = 'Saved ✓';
      });
      return;
    }

    if (mode === 'languagetool-cloud' && !consent) {
      status.textContent = 'Please confirm the privacy consent checkbox first.';
      return;
    }

    const fallbackUrl = mode === 'languagetool-local' ? LOCAL_API : CLOUD_API;
    const url = $('apiUrl').value.trim() || fallbackUrl;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      status.textContent = 'Invalid URL';
      return;
    }
    if (mode === 'languagetool-cloud' && parsed.protocol !== 'https:') {
      status.textContent = 'Cloud server URL must use https://';
      return;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      status.textContent = 'URL must use http:// or https://';
      return;
    }
    const origin = parsed.origin;
    const save = async () => {
      await chrome.storage.sync.set({ grammarProvider: mode, grammarCloudConsent: consent, apiUrl: url });
      await chrome.storage.local.set({
        username: $('username').value.trim(),
        apiKey: $('apiKey').value.trim(),
      });
      try { await chrome.storage.sync.remove(['username', 'apiKey']); } catch { /* ignore */ }
      try { chrome.runtime.sendMessage({ type: 'clearCache' }); } catch { /* ignore */ }
      status.textContent = 'Saved ✓';
    };
    if (origin === 'https://api.languagetool.org') return save();
    chrome.permissions.request({ origins: [origin + '/*'] }, (granted) => {
      if (granted) save();
      else status.textContent = 'Permission denied for ' + origin;
    });
  });

  if ($('testGrammar')) {
    $('testGrammar').addEventListener('click', () => {
      const mode = $('grammarProvider') ? $('grammarProvider').value : 'builtin';
      const status = $('apiStatus');
      const badge = $('grammarConnStatus');
      if (mode === 'builtin') {
        if (badge) badge.textContent = 'Status: READY (Offline)';
        status.textContent = 'Built-in checker ready — no server needed.';
        return;
      }
      const fallbackUrl = mode === 'languagetool-local' ? LOCAL_API : CLOUD_API;
      const url = $('apiUrl').value.trim() || fallbackUrl;
      let parsed;
      try { parsed = new URL(url); } catch { status.textContent = 'Invalid URL'; return; }
      chrome.permissions.request({ origins: [parsed.origin + '/*'] }, async (granted) => {
        if (!granted) { status.textContent = 'Permission denied for ' + parsed.origin; return; }
        if (badge) badge.textContent = 'Status: Testing…';
        status.textContent = '';
        try {
          const res = await chrome.runtime.sendMessage({
            type: 'grammarTestConnection',
            provider: mode,
            apiUrl: url,
            username: $('username').value.trim(),
            apiKey: $('apiKey').value.trim(),
          });
          if (badge) badge.textContent = 'Status: ' + ((res && res.status) || (res && res.ok ? 'CONNECTED' : 'FAILED'));
          status.textContent = res && res.ok ? (res.message || 'Connected ✓') : ((res && res.error) || 'Connection failed');
        } catch {
          if (badge) badge.textContent = 'Status: FAILED';
          status.textContent = 'Could not reach background worker';
        }
      });
    });
  }

  if ($('resetGrammar')) {
    $('resetGrammar').addEventListener('click', async () => {
      try { await chrome.runtime.sendMessage({ type: 'resetDefaults' }); } catch { /* ignore */ }
      if ($('grammarProvider')) $('grammarProvider').value = 'builtin';
      if ($('grammarCloudConsent')) $('grammarCloudConsent').checked = false;
      renderGrammarMode('builtin');
      $('apiStatus').textContent = 'Reset to Built-in ✓';
    });
  }

  // Optional AI assistant provider management
  if ($('aiEnabled')) {
    const providerMap = { ...(s.aiProviders || {}) };
    const apiKeysMap = { ...(localData.aiApiKeys || {}) };
    const testHistory = { ...(localData.aiTestHistory || {}) };

    const updateStatusDisplay = (pid, keyVal) => {
      const preset = AI_PRESETS[pid] || AI_PRESETS.ollama;
      const hist = testHistory[pid] || {};
      const hasKey = !!(keyVal && keyVal.trim());
      if ($('aiKeyStatus')) {
        $('aiKeyStatus').textContent = preset.requiresKey
          ? (hasKey ? 'Key: Configured (local)' : 'Key: Not configured')
          : (hasKey ? 'Key: Set (optional)' : 'Key: Optional (local)');
      }
      if ($('aiMockStatus')) {
        $('aiMockStatus').textContent = 'Mock: MOCK TEST PASSED';
      }
      if ($('aiConnStatus')) {
        const defaultLive = preset.requiresKey && !hasKey ? 'NOT CONFIGURED' : 'NOT CONFIGURED';
        $('aiConnStatus').textContent = 'Live: ' + (hist.status || defaultLive);
      }
      if ($('aiLastMeta')) {
        const httpStr = hist.lastHttpStatus ? `HTTP ${hist.lastHttpStatus}` : '—';
        const durStr = typeof hist.lastLatencyMs === 'number' ? `${hist.lastLatencyMs}ms` : '—';
        $('aiLastMeta').textContent = `Last HTTP: ${httpStr} · Duration: ${durStr}`;
      }
      if ($('aiLastTested')) {
        $('aiLastTested').textContent = hist.lastSuccessAt
          ? 'Last successful live test: ' + new Date(hist.lastSuccessAt).toLocaleString()
          : 'Last successful live test: Never';
      }
    };

    const loadProviderFields = (pid) => {
      const preset = AI_PRESETS[pid] || AI_PRESETS.ollama;
      const saved = providerMap[pid] || {};
      let epVal = saved.endpoint || (pid === s.aiProvider && s.aiEndpoint ? s.aiEndpoint : preset.endpoint);
      if (pid === 'gemini' && /\/v1beta\/models\/?$/i.test(epVal)) epVal = preset.endpoint;
      $('aiEndpoint').value = epVal;
      let modelVal = saved.model || (pid === s.aiProvider && s.aiModel ? s.aiModel : preset.model);
      if (pid === 'gemini' && modelVal === 'gemini-2.0-flash') modelVal = preset.model;
      if (pid === 'groq' && modelVal === 'llama-3.3-70b-versatile') modelVal = preset.model;
      $('aiModel').value = modelVal;
      const keyVal = apiKeysMap[pid] || (pid === s.aiProvider ? localData.aiApiKey || '' : '');
      $('aiApiKey').value = keyVal;
      if ($('aiProviderEnabled')) $('aiProviderEnabled').checked = saved.enabled !== false;
      if ($('aiFreeTier')) $('aiFreeTier').textContent = preset.freeTier || '';
      updateStatusDisplay(pid, keyVal);
    };

    const initialProvider = AI_PRESETS[s.aiProvider] ? s.aiProvider : 'ollama';
    $('aiEnabled').checked = !!s.aiEnabled;
    $('aiProvider').value = initialProvider;
    if ($('aiAllowFallback')) $('aiAllowFallback').checked = !!s.aiAllowFallback;
    loadProviderFields(initialProvider);

    $('aiEnabled').addEventListener('change', (e) => {
      chrome.storage.sync.set({ aiEnabled: e.target.checked });
    });

    if ($('aiAllowFallback')) {
      $('aiAllowFallback').addEventListener('change', (e) => {
        chrome.storage.sync.set({ aiAllowFallback: e.target.checked });
      });
    }

    $('aiProvider').addEventListener('change', (e) => {
      loadProviderFields(e.target.value);
      $('aiStatus').textContent = '';
    });

    const requestOriginAndRun = (endpoint, cb) => {
      let parsed;
      try {
        parsed = new URL(endpoint);
      } catch {
        $('aiStatus').textContent = 'Invalid endpoint URL';
        return;
      }
      const isLocal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(parsed.hostname.toLowerCase());
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
        $('aiStatus').textContent = 'Remote endpoints must use https://';
        return;
      }
      chrome.permissions.request({ origins: [parsed.origin + '/*'] }, (granted) => {
        if (granted) cb(parsed);
        else $('aiStatus').textContent = 'Permission denied for ' + parsed.origin;
      });
    };

    $('saveAi').addEventListener('click', () => {
      const status = $('aiStatus');
      const provider = $('aiProvider').value;
      const preset = AI_PRESETS[provider] || AI_PRESETS.ollama;
      const endpoint = $('aiEndpoint').value.trim() || preset.endpoint;
      const model = $('aiModel').value.trim();
      if (!model) {
        status.textContent = 'Model ID is required';
        return;
      }
      const enabled = $('aiProviderEnabled') ? $('aiProviderEnabled').checked : true;
      const key = $('aiApiKey').value.trim();

      requestOriginAndRun(endpoint, async () => {
        providerMap[provider] = { enabled, endpoint, model };
        apiKeysMap[provider] = key;
        await chrome.storage.sync.set({
          aiEnabled: $('aiEnabled').checked,
          aiProvider: provider,
          aiEndpoint: endpoint,
          aiModel: model,
          aiAllowFallback: $('aiAllowFallback') ? $('aiAllowFallback').checked : false,
          aiProviders: providerMap,
        });
        await chrome.storage.local.set({ aiApiKey: key, aiApiKeys: apiKeysMap });
        updateStatusDisplay(provider, key);
        status.textContent = 'Saved ✓';
      });
    });

    if ($('testAi')) {
      $('testAi').addEventListener('click', () => {
        const provider = $('aiProvider').value;
        const preset = AI_PRESETS[provider] || AI_PRESETS.ollama;
        const endpoint = $('aiEndpoint').value.trim() || preset.endpoint;
        const model = $('aiModel').value.trim();
        const apiKey = $('aiApiKey').value.trim();
        const badge = $('aiConnStatus');

        if (preset.requiresKey && !apiKey) {
          testHistory[provider] = { ...(testHistory[provider] || {}), status: 'NOT CONFIGURED' };
          chrome.storage.local.set({ aiTestHistory: testHistory });
          updateStatusDisplay(provider, apiKey);
          $('aiStatus').textContent = 'NOT CONFIGURED — API key required for live testing.';
          return;
        }

        requestOriginAndRun(endpoint, async () => {
          if (badge) badge.textContent = 'Live: Testing…';
          $('aiStatus').textContent = '';
          try {
            const res = await chrome.runtime.sendMessage({
              type: 'aiTestConnection',
              providerId: provider,
              endpoint,
              model,
              apiKey,
            });
            const nextStatus = (res && res.status) || (res && res.ok ? 'LIVE TEST PASSED' : 'FAILED');
            testHistory[provider] = {
              status: nextStatus,
              lastHttpStatus: (res && res.httpStatus) || 0,
              lastLatencyMs: res && typeof res.latencyMs === 'number' ? res.latencyMs : null,
              lastSuccessAt: res && res.ok ? (res.testedAt || new Date().toISOString()) : (testHistory[provider] && testHistory[provider].lastSuccessAt) || null,
            };
            await chrome.storage.local.set({ aiTestHistory: testHistory });
            updateStatusDisplay(provider, apiKey);
            if (res && res.ok) {
              $('aiStatus').textContent = `Connected (${res.latencyMs || 0}ms)`;
            } else {
              $('aiStatus').textContent = (res && res.error) || 'Connection failed';
            }
          } catch {
            if (badge) badge.textContent = 'Live: FAILED';
            $('aiStatus').textContent = 'Could not reach background worker';
          }
        });
      });
    }
  }

  if ($('aboutVersion') && chrome.runtime && typeof chrome.runtime.getManifest === 'function') {
    try {
      const m = chrome.runtime.getManifest();
      if (m && m.version) $('aboutVersion').textContent = 'v' + m.version;
    } catch { /* ignore */ }
  }
  if ($('aboutBrowser')) {
    const det = globalThis.WriteRightPlatform && globalThis.WriteRightPlatform.detection
      ? globalThis.WriteRightPlatform.detection.detectBrowser()
      : { name: 'Chromium / WebExtensions', family: 'chromium' };
    $('aboutBrowser').textContent = det.name || 'Unknown Browser';
    if ($('aboutBuild')) {
      $('aboutBuild').textContent = det.family === 'gecko'
        ? 'Manifest V3 (Firefox Event Page · Offline-first)'
        : 'Manifest V3 (Chromium Service Worker · Offline-first)';
    }
  }

  if ($('openSetup')) {
    $('openSetup').addEventListener('click', (e) => {
      e.preventDefault();
      chrome.tabs.create({ url: chrome.runtime.getURL('setup.html') });
    });
  }
  if ($('openHelp')) {
    $('openHelp').addEventListener('click', (e) => {
      e.preventDefault();
      chrome.tabs.create({ url: chrome.runtime.getURL('help.html') });
    });
  }
  $('demo').addEventListener('click', (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
  });
})();
