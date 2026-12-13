'use strict';

// Phase 17 — User-Friendly Grammar Configuration, Consent, Local/Cloud Modes & Setup Wizard Tests

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const Engine = require('../grammar-engine.js');

const syncStore = {};
const localStore = {};
const sessionStore = {};

globalThis.chrome = {
  runtime: {
    id: 'test-ext',
    onInstalled: { addListener: () => {} },
    onMessage: { addListener: () => {} },
    getURL: (p) => `chrome-extension://test/${p}`,
  },
  storage: {
    sync: {
      get: async (defaults) => {
        if (defaults === null) return { ...syncStore };
        const out = {};
        for (const [k, v] of Object.entries(defaults)) out[k] = k in syncStore ? syncStore[k] : v;
        return out;
      },
      set: async (obj) => Object.assign(syncStore, obj),
      remove: async (keys) => { for (const k of Array.isArray(keys) ? keys : [keys]) delete syncStore[k]; },
    },
    local: {
      get: async (defaults) => {
        if (typeof defaults === 'string') return { [defaults]: localStore[defaults] };
        const out = {};
        for (const [k, v] of Object.entries(defaults)) out[k] = k in localStore ? localStore[k] : v;
        return out;
      },
      set: async (obj) => Object.assign(localStore, obj),
    },
    session: {
      get: async (key) => ({ [key]: sessionStore[key] }),
      set: async (obj) => Object.assign(sessionStore, obj),
      remove: async (key) => { delete sessionStore[key]; },
    },
  },
};

const bg = require('../background.js');

function resetStores() {
  for (const k of Object.keys(syncStore)) delete syncStore[k];
  for (const k of Object.keys(localStore)) delete localStore[k];
  for (const k of Object.keys(sessionStore)) delete sessionStore[k];
  bg._resetForTests();
}

test('Phase 17: Built-in mode works completely without internet and catches grammar errors locally', async () => {
  resetStores();
  syncStore.grammarProvider = 'builtin';

  const res = await bg.check({ text: "Their going to the store yesterday, and she don't know.", language: 'auto', picky: false }, 't1:0');
  assert.equal(res.provider, 'builtin');
  assert.equal(res.language, 'Built-in (Offline)');
  assert.deepEqual(res.matches, []);

  // Local engine catches errors without any external server
  const localMatches = Engine.processMatches("Their going to the store yesterday, and she don't know.", res.matches);
  assert.equal(localMatches.length, 2);
  assert.equal(
    Engine.applyMatchesToText("Their going to the store yesterday, and she don't know.", localMatches),
    "They went to the store yesterday, and she doesn't know."
  );

  // Built-in Test Connection succeeds instantly offline
  const conn = await bg.testGrammarConnection({ provider: 'builtin' });
  assert.equal(conn.ok, true);
  assert.equal(conn.status, 'READY');
});

test('Phase 17: LanguageTool Cloud enforces privacy consent, HTTPS endpoint validation, and missing credentials detection', async () => {
  resetStores();
  syncStore.grammarProvider = 'languagetool-cloud';
  syncStore.grammarCloudConsent = false;
  syncStore.apiUrl = 'https://api.languagetoolplus.com/v2';

  // Blocked without explicit user consent
  await assert.rejects(
    () => bg.check({ text: 'Check consent enforcement.', language: 'en-US', picky: false }, 't2:0'),
    /privacy consent/i
  );

  // Plaintext HTTP rejected for Cloud mode
  const badUrl = await bg.testGrammarConnection({ provider: 'languagetool-cloud', apiUrl: 'http://api.languagetoolplus.com/v2' });
  assert.equal(badUrl.ok, false);
  assert.equal(badUrl.status, 'FAILED');
  assert.match(badUrl.error, /https:\/\//i);

  // Missing credentials on LanguageTool Cloud Plus returns NOT CONFIGURED
  const noCreds = await bg.testGrammarConnection({
    provider: 'languagetool-cloud',
    apiUrl: 'https://api.languagetoolplus.com/v2',
    username: '',
    apiKey: '',
  });
  assert.equal(noCreds.ok, false);
  assert.equal(noCreds.status, 'NOT CONFIGURED');
});

test('Phase 17: Local LanguageTool mode connects to local server, rejects invalid endpoints, and never silently falls back when unavailable', async () => {
  resetStores();
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ language: { name: 'English (US)' }, matches: [] }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    const localUrl = `http://127.0.0.1:${port}/v2`;
    syncStore.grammarProvider = 'languagetool-local';
    syncStore.apiUrl = localUrl;

    const conn = await bg.testGrammarConnection({ provider: 'languagetool-local', apiUrl: localUrl });
    assert.equal(conn.ok, true);
    assert.equal(conn.status, 'CONNECTED');

    // Invalid endpoint rejected
    const bad = await bg.testGrammarConnection({ provider: 'languagetool-local', apiUrl: 'javascript:alert(1)' });
    assert.equal(bad.ok, false);
    assert.equal(bad.status, 'FAILED');
  } finally {
    await new Promise((r) => server.close(r));
  }

  // Now server is stopped -> must report UNAVAILABLE and never silently switch to builtin
  const downConn = await bg.testGrammarConnection({ provider: 'languagetool-local', apiUrl: `http://127.0.0.1:${port}/v2` });
  assert.equal(downConn.ok, false);
  assert.equal(downConn.status, 'UNAVAILABLE');
  await assert.rejects(
    () => bg.check({ text: 'Local server is now offline.', language: 'en-US', picky: false }, 't3:0'),
    /Could not reach your local LanguageTool server/i
  );
});

test('Phase 17: Provider switching and Reset to recommended defaults work cleanly', async () => {
  resetStores();
  syncStore.grammarProvider = 'languagetool-cloud';
  syncStore.grammarCloudConsent = true;
  syncStore.picky = true;

  const res = await bg.resetGrammarDefaults();
  assert.equal(res.ok, true);
  assert.equal(syncStore.grammarProvider, 'builtin');
  assert.equal(syncStore.grammarCloudConsent, false);
  assert.equal(syncStore.picky, false);
});

test('Phase 17: First-run setup wizard (setup.html) and Help Center (help.html) contain all required steps and sections', () => {
  const setupHtml = fs.readFileSync(path.join(__dirname, '..', 'setup.html'), 'utf8');
  for (let i = 1; i <= 6; i++) {
    assert.ok(setupHtml.includes(`data-step="${i}"`), `Setup wizard missing step ${i}`);
  }
  assert.ok(setupHtml.includes('skipNow'), 'Setup wizard must allow skipping to Built-in mode');
  assert.ok(setupHtml.includes('wConsent'), 'Setup wizard must include privacy consent checkbox');

  const helpHtml = fs.readFileSync(path.join(__dirname, '..', 'help.html'), 'utf8');
  for (const id of ['getting-started', 'grammar-setup', 'lt-cloud', 'lt-local', 'ai-setup', 'ollama', 'lmstudio', 'dictionary', 'actions', 'privacy', 'troubleshooting']) {
    assert.ok(helpHtml.includes(`id="${id}"`), `Help Center missing section #${id}`);
  }
  assert.ok(helpHtml.includes('docker run'), 'Help Center must include Windows PowerShell Docker command');
});
