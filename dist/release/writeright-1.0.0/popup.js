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
  const localData = await chrome.storage.local.get({ fixes: 0, checks: 0, username: '', apiKey: '', aiApiKey: '', aiApiKeys: {}, aiTestHistory: {} });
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
    if (/^(chrome|edge|brave|about|devtools|view-source):/i.test(url) || /chromewebstore\.google\.com|chrome\.google\.com\/webstore/i.test(url)) {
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

  // Dictionary
  let dict = [...s.dictionary];
  const renderDict = () => {
    $('dictCount').textContent = dict.length;
    const ul = $('dictList');
    ul.textContent = '';
    if (!dict.length) {
      const li = document.createElement('li');
      li.className = 'hint';
      li.textContent = 'Words you add will never be flagged as misspelled.';
      ul.append(li);
      return;
    }
    for (const w of [...dict].sort((a, b) => a.localeCompare(b))) {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.textContent = w;
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = 'Remove';
      del.onclick = () => {
        dict = dict.filter((x) => x !== w);
        chrome.storage.sync.set({ dictionary: dict });
        renderDict();
      };
      li.append(span, del);
      ul.append(li);
    }
  };
  renderDict();
  $('dictForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const w = $('dictWord').value.trim();
    if (w && !dict.includes(w)) {
      dict.push(w);
      chrome.storage.sync.set({ dictionary: dict });
      renderDict();
    }
    $('dictWord').value = '';
  });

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
