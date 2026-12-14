// WriteRight — background service worker
// Talks to the LanguageTool API on behalf of content scripts (avoids page CORS/CSP issues),
// caches results across service worker restarts (hashed keys in chrome.storage.session),
// cancels superseded requests, validates configuration, and enforces rate limits.

// Load optional AI provider abstraction (kept strictly separate from LanguageTool)
if (typeof importScripts === 'function') {
  try { importScripts('ai-provider.js'); } catch { /* optional */ }
}
const AI = typeof globalThis !== 'undefined' && globalThis.WriteRightAI
  ? globalThis.WriteRightAI
  : (typeof require === 'function' ? require('./ai-provider.js') : null);

const DEFAULT_API = 'https://api.languagetool.org/v2';
const CLOUD_DEFAULT_API = 'https://api.languagetoolplus.com/v2';
const LOCAL_DEFAULT_API = 'http://localhost:8010/v2';
const VALID_GRAMMAR_PROVIDERS = new Set(['builtin', 'languagetool-cloud', 'languagetool-local']);
const MAX_CHARS = 20000;
const REQUEST_TIMEOUT_MS = 15000;
const PUBLIC_MIN_INTERVAL_MS = 1500; // free public API allows ~20 requests/minute
const LOCAL_MIN_INTERVAL_MS = 150;   // self-hosted local server needs minimal throttling
const CACHE_SIZE = 40;
const SESSION_CACHE_KEY = 'wr_check_cache_v1';

const DEFAULTS = {
  enabled: true,
  disabledSites: [],
  dictionary: [],
  language: 'auto',
  picky: false,
  theme: 'auto',
  grammarProvider: 'builtin',
  grammarCloudConsent: false,
  setupCompleted: false,
  apiUrl: DEFAULT_API,
  aiEnabled: false,
  aiProvider: 'ollama',
  aiEndpoint: 'http://localhost:11434/api/chat',
  aiModel: 'llama3.2',
  aiAllowFallback: false,
  aiProviders: {},
};

const LANG_RE = /^(auto|[a-z]{2,3}(-[A-Za-z]{2,4})?)$/;

const memCache = new Map();
const inFlightBySender = new Map(); // senderKey -> AbortController
let lastRequestAt = 0;

// ------------------------------------------------------------ config & utils
function isLocalUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    return (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '[::1]' ||
      h === '::1' ||
      h.endsWith('.local') ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(h) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)
    );
  } catch {
    return false;
  }
}

function validateGrammarEndpoint(urlStr, provider) {
  if (typeof urlStr !== 'string' || !urlStr.trim()) return null;
  try {
    const u = new URL(urlStr.trim());
    if (u.username || u.password) return null;
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (provider === 'languagetool-cloud' && u.protocol !== 'https:') return null;
    if (u.hostname.startsWith('169.254.') || u.hostname === '0.0.0.0') return null;
    return u.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function validateApiUrl(urlStr) {
  if (typeof urlStr !== 'string' || !urlStr.trim()) return DEFAULT_API;
  try {
    const u = new URL(urlStr.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return DEFAULT_API;
    return u.toString().replace(/\/+$/, '');
  } catch {
    return DEFAULT_API;
  }
}

function validateLanguage(lang) {
  if (typeof lang !== 'string') return 'auto';
  const trimmed = lang.trim();
  return LANG_RE.test(trimmed) ? trimmed : 'auto';
}

function validateConfig(raw = {}) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: typeof cfg.enabled === 'boolean' ? cfg.enabled : DEFAULTS.enabled,
    disabledSites: Array.isArray(cfg.disabledSites)
      ? cfg.disabledSites.filter((s) => typeof s === 'string' && s.trim())
      : [],
    dictionary: Array.isArray(cfg.dictionary)
      ? cfg.dictionary.filter((s) => typeof s === 'string' && s.trim())
      : [],
    language: validateLanguage(cfg.language),
    picky: typeof cfg.picky === 'boolean' ? cfg.picky : false,
    theme: ['auto', 'light', 'dark'].includes(cfg.theme) ? cfg.theme : 'auto',
    grammarProvider: VALID_GRAMMAR_PROVIDERS.has(cfg.grammarProvider) ? cfg.grammarProvider : 'builtin',
    grammarCloudConsent: !!cfg.grammarCloudConsent,
    apiUrl: validateApiUrl(cfg.apiUrl),
    username: typeof cfg.username === 'string' ? cfg.username.trim() : '',
    apiKey: typeof cfg.apiKey === 'string' ? cfg.apiKey.trim() : '',
  };
}

// Non-cryptographic FNV-1a 64-bit hex hash (two 32-bit lanes) so raw user text is never
// stored as a cache key in memory or chrome.storage.session.
function hashText(str) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + ':' + str.length;
}

// Truncate large documents cleanly at a word boundary near maxChars so the last word is not cut in half.
function truncateAtBoundary(text, maxChars = MAX_CHARS) {
  if (typeof text !== 'string' || text.length <= maxChars) return text || '';
  let cut = maxChars;
  while (cut > maxChars - 100 && cut > 0 && /\S/.test(text[cut])) cut--;
  return cut > 0 ? text.slice(0, cut) : text.slice(0, maxChars);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ----------------------------------------------------- session-backed cache
async function getCached(key) {
  if (memCache.has(key)) {
    const hit = memCache.get(key);
    memCache.delete(key);
    memCache.set(key, hit);
    return hit;
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session) {
      const store = await chrome.storage.session.get(SESSION_CACHE_KEY);
      const entries = Array.isArray(store[SESSION_CACHE_KEY]) ? store[SESSION_CACHE_KEY] : [];
      const found = entries.find((e) => e && e.k === key);
      if (found && found.v) {
        memCache.set(key, found.v);
        return found.v;
      }
    }
  } catch { /* session storage unavailable */ }
  return null;
}

async function setCached(key, value) {
  memCache.delete(key);
  memCache.set(key, value);
  while (memCache.size > CACHE_SIZE) {
    memCache.delete(memCache.keys().next().value);
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session) {
      const entries = [...memCache.entries()].map(([k, v]) => ({ k, v }));
      await chrome.storage.session.set({ [SESSION_CACHE_KEY]: entries });
    }
  } catch { /* ignore quota / session storage errors */ }
}

// ------------------------------------------------------ credentials loading
// Credentials are stored in chrome.storage.local (never synced to cloud profiles).
// Legacy credentials in chrome.storage.sync are migrated once and removed from sync.
async function loadConfig() {
  const syncCfg = await chrome.storage.sync.get({
    grammarProvider: '',
    grammarCloudConsent: false,
    apiUrl: '',
    username: '',
    apiKey: '',
  });
  const localCreds = await chrome.storage.local.get({
    username: '',
    apiKey: '',
  });

  let username = localCreds.username || syncCfg.username || '';
  let apiKey = localCreds.apiKey || syncCfg.apiKey || '';

  // One-time migration off chrome.storage.sync for better credential privacy
  if ((syncCfg.username || syncCfg.apiKey) && (!localCreds.username && !localCreds.apiKey)) {
    try {
      await chrome.storage.local.set({ username, apiKey });
      await chrome.storage.sync.remove(['username', 'apiKey']);
    } catch { /* best-effort migration */ }
  }

  let provider = syncCfg.grammarProvider;
  let legacyApiMode = false;
  if (!VALID_GRAMMAR_PROVIDERS.has(provider)) {
    // Backward compatibility: if an existing config explicitly set apiUrl without grammarProvider
    if (typeof syncCfg.apiUrl === 'string' && syncCfg.apiUrl.trim()) {
      provider = isLocalUrl(syncCfg.apiUrl) ? 'languagetool-local' : 'languagetool-cloud';
      legacyApiMode = true;
    } else {
      provider = 'builtin';
    }
  }

  const defaultUrlForProvider =
    provider === 'languagetool-local'
      ? LOCAL_DEFAULT_API
      : provider === 'languagetool-cloud'
        ? CLOUD_DEFAULT_API
        : DEFAULT_API;

  const validated = validateConfig({
    grammarProvider: provider,
    grammarCloudConsent: !!syncCfg.grammarCloudConsent,
    apiUrl: syncCfg.apiUrl || defaultUrlForProvider,
    username,
    apiKey,
  });
  validated.legacyApiMode = legacyApiMode;
  return validated;
}

// --------------------------------------------------------- check execution
async function check({ text, language, picky }, senderKey = 'global') {
  if (typeof text !== 'string' || text.trim().length < 3) {
    return { matches: [], language: '' };
  }

  const boundedText = truncateAtBoundary(text, MAX_CHARS);
  const cfg = await loadConfig();

  // Mode 1: Built-in offline WriteRight grammar (zero network, zero API key, zero Docker)
  if (cfg.grammarProvider === 'builtin') {
    return { matches: [], language: 'Built-in (Offline)', provider: 'builtin' };
  }

  // Mode 2: LanguageTool Cloud requires explicit user privacy consent
  if (cfg.grammarProvider === 'languagetool-cloud' && !cfg.grammarCloudConsent && !cfg.legacyApiMode) {
    throw new Error('LanguageTool Cloud requires your privacy consent before sending text. Open WriteRight settings to confirm.');
  }

  const lang = validateLanguage(language);
  const isPicky = !!picky;
  const base = cfg.apiUrl;
  const localServer = cfg.grammarProvider === 'languagetool-local' || isLocalUrl(base);

  const key = `${base}|${lang}|${isPicky ? 1 : 0}|${hashText(boundedText)}`;
  const cached = await getCached(key);
  if (cached) return cached;

  // Cancel any outdated in-flight request for the same tab/frame
  if (inFlightBySender.has(senderKey)) {
    try { inFlightBySender.get(senderKey).abort('superseded'); } catch { /* ignore */ }
    inFlightBySender.delete(senderKey);
  }
  const controller = new AbortController();
  inFlightBySender.set(senderKey, controller);

  // Atomic throttle (lighter for local self-hosted servers)
  const minInterval = localServer ? LOCAL_MIN_INTERVAL_MS : PUBLIC_MIN_INTERVAL_MS;
  const now = Date.now();
  const scheduled = Math.max(now, lastRequestAt + minInterval);
  lastRequestAt = scheduled;
  if (scheduled > now) {
    await sleep(scheduled - now);
    if (controller.signal.aborted) {
      return { aborted: true, matches: [], language: '' };
    }
  }

  const body = new URLSearchParams({ text: boundedText, language: lang });
  if (lang === 'auto') body.set('preferredVariants', 'en-US,de-DE,pt-BR,ca-ES');
  if (isPicky) body.set('level', 'picky');
  if (cfg.username && cfg.apiKey) {
    body.set('username', cfg.username);
    body.set('apiKey', cfg.apiKey);
  }

  const timeoutId = setTimeout(() => {
    try { controller.abort('timeout'); } catch { /* ignore */ }
  }, REQUEST_TIMEOUT_MS);

  let res;
  try {
    res = await fetch(`${base}/check`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body,
      signal: controller.signal,
    });
  } catch (e) {
    clearTimeout(timeoutId);
    if (inFlightBySender.get(senderKey) === controller) inFlightBySender.delete(senderKey);
    if (controller.signal.aborted) {
      if (controller.signal.reason === 'superseded') {
        return { aborted: true, matches: [], language: '' };
      }
      throw new Error('Grammar check timed out. The server may be busy or unavailable.');
    }
    if (localServer) {
      throw new Error(`Could not reach your local LanguageTool server (${new URL(base).host}). Make sure it is running.`);
    }
    throw new Error('Could not reach the grammar server. Check your internet connection.');
  } finally {
    clearTimeout(timeoutId);
    if (inFlightBySender.get(senderKey) === controller) inFlightBySender.delete(senderKey);
  }

  if (res.status === 429) {
    const retryAfter = parseInt(res.headers && res.headers.get ? res.headers.get('Retry-After') : '', 10);
    const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 15000;
    const err = new Error('Rate limit reached — pausing checks for a moment.');
    err.retryAfterMs = retryAfterMs;
    throw err;
  }
  if (res.status === 413) throw new Error('Text is too long to check.');
  if (!res.ok) throw new Error(`Grammar server error (${res.status}).`);

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('Grammar server returned an invalid response.');
  }

  if (!data || typeof data !== 'object' || !Array.isArray(data.matches)) {
    throw new Error('Grammar server returned an unexpected payload.');
  }

  const rawLang = data.language
    ? (data.language.detectedLanguage && lang === 'auto'
        ? data.language.detectedLanguage.name
        : data.language.name)
    : '';
  const cleanLang = typeof rawLang === 'string' && rawLang !== 'null' && rawLang !== 'undefined' ? rawLang : '';
  const result = {
    matches: data.matches,
    language: cleanLang,
    truncated: text.length > boundedText.length,
  };

  await setCached(key, result);

  try {
    const { checks = 0 } = await chrome.storage.local.get('checks');
    chrome.storage.local.set({ checks: (checks || 0) + 1 });
  } catch { /* ignore stats error */ }

  return result;
}

async function loadAiConfig() {
  const syncAi = await chrome.storage.sync.get({
    aiEnabled: false,
    aiProvider: 'ollama',
    aiEndpoint: 'http://localhost:11434/api/chat',
    aiModel: 'llama3.2',
    aiAllowFallback: false,
    aiProviders: {},
  });
  const localAi = await chrome.storage.local.get({ aiApiKey: '', aiApiKeys: {} });
  const providerId = typeof syncAi.aiProvider === 'string' ? syncAi.aiProvider : 'ollama';
  const map = syncAi.aiProviders && typeof syncAi.aiProviders === 'object' ? syncAi.aiProviders : {};
  const keys = localAi.aiApiKeys && typeof localAi.aiApiKeys === 'object' ? localAi.aiApiKeys : {};
  const primaryEntry = map[providerId] && typeof map[providerId] === 'object' ? map[providerId] : {};

  const fallbackProviders = Object.entries(map)
    .filter(([id, cfg]) => id !== providerId && cfg && cfg.enabled)
    .map(([id, cfg]) => ({
      id,
      enabled: true,
      endpoint: typeof cfg.endpoint === 'string' ? cfg.endpoint.trim() : '',
      model: typeof cfg.model === 'string' ? cfg.model.trim() : '',
      apiKey: typeof keys[id] === 'string' ? keys[id].trim() : '',
    }));

  let resolvedModel = typeof (primaryEntry.model || syncAi.aiModel) === 'string'
    ? (primaryEntry.model || syncAi.aiModel).trim()
    : '';
  if (providerId === 'groq' && resolvedModel === 'llama-3.3-70b-versatile') {
    resolvedModel = 'openai/gpt-oss-120b';
  }

  return {
    aiEnabled: !!syncAi.aiEnabled,
    aiProvider: providerId,
    aiEndpoint: typeof (primaryEntry.endpoint || syncAi.aiEndpoint) === 'string'
      ? (primaryEntry.endpoint || syncAi.aiEndpoint).trim()
      : '',
    aiModel: resolvedModel,
    aiApiKey: typeof (keys[providerId] || localAi.aiApiKey) === 'string'
      ? (keys[providerId] || localAi.aiApiKey).trim()
      : '',
    aiAllowFallback: !!syncAi.aiAllowFallback,
    fallbackProviders,
  };
}

async function runAi(msg) {
  if (!AI) throw new Error('AI provider module is unavailable.');
  const config = await loadAiConfig();
  return AI.runAiAction({
    actionId: msg.actionId,
    text: msg.text,
    config,
    userTriggered: !!msg.userTriggered,
  });
}

async function testAiConnection(msg) {
  if (!AI) throw new Error('AI provider module is unavailable.');
  const syncAi = await chrome.storage.sync.get({
    aiProvider: 'ollama',
    aiEndpoint: '',
    aiModel: '',
    aiProviders: {},
  });
  const localAi = await chrome.storage.local.get({ aiApiKey: '', aiApiKeys: {} });
  const map = syncAi.aiProviders && typeof syncAi.aiProviders === 'object' ? syncAi.aiProviders : {};
  const keys = localAi.aiApiKeys && typeof localAi.aiApiKeys === 'object' ? localAi.aiApiKeys : {};
  const providerId = typeof msg.providerId === 'string' && msg.providerId.trim()
    ? msg.providerId.trim()
    : (typeof syncAi.aiProvider === 'string' ? syncAi.aiProvider : 'ollama');
  const savedEntry = map[providerId] && typeof map[providerId] === 'object' ? map[providerId] : {};

  const savedEndpoint = savedEntry.endpoint || (providerId === syncAi.aiProvider ? syncAi.aiEndpoint : '') || '';
  const savedModel = savedEntry.model || (providerId === syncAi.aiProvider ? syncAi.aiModel : '') || undefined;
  const endpoint = typeof msg.endpoint === 'string' && msg.endpoint.trim()
    ? msg.endpoint.trim()
    : (typeof savedEndpoint === 'string' ? savedEndpoint.trim() : '');
  let model = typeof msg.model === 'string' && msg.model.trim()
    ? msg.model.trim()
    : (typeof savedModel === 'string' && savedModel.trim() ? savedModel.trim() : undefined);
  if (providerId === 'groq' && model === 'llama-3.3-70b-versatile') {
    model = 'openai/gpt-oss-120b';
  }
  const apiKey = typeof msg.apiKey === 'string' && msg.apiKey.trim()
    ? msg.apiKey.trim()
    : (keys[providerId] || (providerId === syncAi.aiProvider ? localAi.aiApiKey : '') || '');
  return AI.testProviderConnection({
    providerId,
    endpoint,
    model,
    apiKey,
  });
}

async function listAiLocalModels(msg) {
  if (!AI) throw new Error('AI provider module is unavailable.');
  return AI.listLocalModels({
    providerId: typeof msg.providerId === 'string' ? msg.providerId : 'ollama',
    endpoint: typeof msg.endpoint === 'string' ? msg.endpoint.trim() : '',
  });
}

// Level 2: User-triggered public online dictionary lookup (sends ONLY the single word)
async function dictOnlineLookup({ word } = {}) {
  const clean = typeof word === 'string' ? word.trim().slice(0, 60) : '';
  if (!clean) return { ok: false, error: 'Enter a word to look up.' };
  const controller = new AbortController();
  const timer = setTimeout(() => { try { controller.abort('timeout'); } catch { /* ignore */ } }, 10000);
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.status === 404) {
      return { ok: false, notFound: true, error: `No online dictionary entry found for "${clean}".` };
    }
    if (res.status === 429) {
      return { ok: false, rateLimited: true, error: 'Online dictionary rate limit reached. Try again shortly.' };
    }
    if (!res.ok) {
      return { ok: false, error: `Online dictionary returned HTTP ${res.status}.` };
    }
    const data = await res.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: controller.signal.aborted
        ? 'Online dictionary request timed out.'
        : 'Could not reach the online dictionary. Check your internet connection.',
    };
  } finally {
    clearTimeout(timer);
  }
}

// Level 3: User-triggered AI dictionary enrichment reusing existing configured AI provider
async function dictAiEnrich(msg = {}) {
  if (!AI || typeof AI.enrichDictionaryWord !== 'function') {
    throw new Error('AI enrichment module is unavailable.');
  }
  const config = await loadAiConfig();
  return AI.enrichDictionaryWord({
    word: msg.word,
    contextHint: msg.contextHint || '',
    config,
    userTriggered: !!msg.userTriggered,
  });
}

async function testGrammarConnection({ provider, apiUrl, username, apiKey } = {}) {
  const p = VALID_GRAMMAR_PROVIDERS.has(provider) ? provider : 'builtin';
  if (p === 'builtin') {
    return {
      ok: true,
      status: 'READY',
      provider: 'builtin',
      latencyMs: 0,
      message: 'Built-in offline grammar checker is active. No internet, account, or Docker required.',
    };
  }

  const defaultUrl = p === 'languagetool-local' ? LOCAL_DEFAULT_API : CLOUD_DEFAULT_API;
  const validUrl = validateGrammarEndpoint(apiUrl || defaultUrl, p);
  if (!validUrl) {
    return {
      ok: false,
      status: 'FAILED',
      provider: p,
      error: p === 'languagetool-cloud'
        ? 'Invalid LanguageTool Cloud URL. Cloud endpoints must use https://.'
        : 'Invalid local LanguageTool server URL. Use http://localhost:8010/v2 or a valid http(s) address.',
    };
  }

  const cleanUser = typeof username === 'string' ? username.trim() : '';
  const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';

  if (p === 'languagetool-cloud' && /languagetoolplus\.com/i.test(validUrl) && (!cleanUser || !cleanKey)) {
    return {
      ok: false,
      status: 'NOT CONFIGURED',
      provider: p,
      error: 'LanguageTool Cloud Plus requires your LanguageTool username and API key.',
    };
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => { try { controller.abort('timeout'); } catch { /* ignore */ } }, 12000);
  try {
    const body = new URLSearchParams({ text: 'This is a test.', language: 'en-US' });
    if (cleanUser && cleanKey) {
      body.set('username', cleanUser);
      body.set('apiKey', cleanKey);
    }
    const res = await fetch(`${validUrl}/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: 'FAILED', httpStatus: res.status, latencyMs, provider: p, error: `Authentication failed (${res.status}). Check your LanguageTool username and API key.` };
    }
    if (res.status === 429) {
      return { ok: false, status: 'RATE LIMITED', httpStatus: 429, latencyMs, provider: p, error: 'LanguageTool rate limit reached (429). Please wait and try again.' };
    }
    if (!res.ok) {
      return { ok: false, status: 'FAILED', httpStatus: res.status, latencyMs, provider: p, error: `Grammar server returned HTTP ${res.status}.` };
    }
    const data = await res.json();
    if (!data || !Array.isArray(data.matches)) {
      return { ok: false, status: 'FAILED', httpStatus: res.status, latencyMs, provider: p, error: 'Grammar server returned an unexpected response.' };
    }
    return {
      ok: true,
      status: 'CONNECTED',
      httpStatus: res.status,
      latencyMs,
      provider: p,
      message: `Connected (${latencyMs}ms)`,
    };
  } catch (e) {
    const latencyMs = Date.now() - started;
    if (controller.signal.aborted) {
      return { ok: false, status: 'UNAVAILABLE', latencyMs, provider: p, error: 'Connection timed out. Make sure the server is running and reachable.' };
    }
    return {
      ok: false,
      status: 'UNAVAILABLE',
      latencyMs,
      provider: p,
      error: p === 'languagetool-local'
        ? `Could not reach your local LanguageTool server (${new URL(validUrl).host}). Start your local server and try again.`
        : 'Could not reach LanguageTool Cloud. Check your internet connection and endpoint URL.',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function resetGrammarDefaults() {
  memCache.clear();
  try {
    if (chrome.storage && chrome.storage.session) {
      await chrome.storage.session.remove(SESSION_CACHE_KEY);
    }
  } catch { /* ignore */ }
  await chrome.storage.sync.set({
    grammarProvider: 'builtin',
    grammarCloudConsent: false,
    apiUrl: DEFAULT_API,
    language: 'auto',
    picky: false,
  });
  return { ok: true, grammarProvider: 'builtin' };
}

// ------------------------------------------------------ Chrome listeners
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onInstalled) {
  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    const current = await chrome.storage.sync.get(null);
    const missing = {};
    for (const [k, v] of Object.entries(DEFAULTS)) if (!(k in current)) missing[k] = v;
    if (Object.keys(missing).length) await chrome.storage.sync.set(missing);
    if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('setup.html') });
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    // Reject messages from unknown external extensions/senders
    if (sender && chrome.runtime.id && sender.id && sender.id !== chrome.runtime.id) {
      return false;
    }
    if (!msg || typeof msg !== 'object') return false;
    if (msg.type === 'check') {
      const senderKey = sender && sender.tab ? `${sender.tab.id}:${sender.frameId || 0}` : 'popup';
      check(msg, senderKey)
        .then(sendResponse)
        .catch((e) => {
          const errMsg =
            e && typeof e.message === 'string' && e.message && e.message !== 'null'
              ? e.message
              : e != null && String(e) !== 'null' && String(e) !== 'undefined'
                ? String(e)
                : 'Unknown grammar check error.';
          sendResponse({ error: errMsg, retryAfterMs: e && e.retryAfterMs ? e.retryAfterMs : undefined });
        });
      return true; // async response
    }
    if (msg.type === 'grammarTestConnection') {
      testGrammarConnection(msg)
        .then(sendResponse)
        .catch((e) => sendResponse({ ok: false, status: 'FAILED', error: (e && e.message) || 'Connection test failed.' }));
      return true;
    }
    if (msg.type === 'resetDefaults') {
      resetGrammarDefaults()
        .then(sendResponse)
        .catch((e) => sendResponse({ ok: false, error: (e && e.message) || 'Reset failed.' }));
      return true;
    }
    if (msg.type === 'aiAction') {
      runAi(msg)
        .then(sendResponse)
        .catch((e) => {
          const errMsg = e && typeof e.message === 'string' && e.message ? e.message : 'AI request failed.';
          sendResponse({ error: errMsg });
        });
      return true; // async response
    }
    if (msg.type === 'aiTestConnection') {
      testAiConnection(msg)
        .then(sendResponse)
        .catch((e) => {
          const errMsg = e && typeof e.message === 'string' && e.message ? e.message : 'Connection test failed.';
          sendResponse({ ok: false, status: 'FAILED', error: errMsg });
        });
      return true; // async response
    }
    if (msg.type === 'aiListLocalModels') {
      listAiLocalModels(msg)
        .then(sendResponse)
        .catch((e) => {
          const errMsg = e && typeof e.message === 'string' && e.message ? e.message : 'Could not list local models.';
          sendResponse({ ok: false, status: 'FAILED', models: [], error: errMsg });
        });
      return true; // async response
    }
    if (msg.type === 'dictOnlineLookup') {
      dictOnlineLookup(msg)
        .then(sendResponse)
        .catch((e) => sendResponse({ ok: false, error: (e && e.message) || 'Online dictionary lookup failed.' }));
      return true;
    }
    if (msg.type === 'dictAiEnrich') {
      dictAiEnrich(msg)
        .then(sendResponse)
        .catch((e) => sendResponse({ error: (e && e.message) || 'AI enrichment failed.' }));
      return true;
    }
    if (msg && msg.type === 'clearCache') {
      memCache.clear();
      if (chrome.storage && chrome.storage.session) {
        chrome.storage.session.remove(SESSION_CACHE_KEY).catch(() => {});
      }
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_API,
    CLOUD_DEFAULT_API,
    LOCAL_DEFAULT_API,
    MAX_CHARS,
    isLocalUrl,
    validateApiUrl,
    validateGrammarEndpoint,
    validateLanguage,
    validateConfig,
    hashText,
    truncateAtBoundary,
    check,
    testGrammarConnection,
    resetGrammarDefaults,
    loadAiConfig,
    runAi,
    testAiConnection,
    dictOnlineLookup,
    dictAiEnrich,
    _resetForTests: () => {
      memCache.clear();
      inFlightBySender.clear();
      lastRequestAt = 0;
    },
  };
}
