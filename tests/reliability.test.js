'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');

// Create controllable chrome.storage mock before requiring background.js
const syncStore = {};
const localStore = {};
const sessionStore = {};

globalThis.chrome = {
  runtime: {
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
      remove: async (keys) => {
        for (const k of Array.isArray(keys) ? keys : [keys]) delete syncStore[k];
      },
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

const bg = require(path.join(__dirname, '..', 'background.js'));

function resetStores() {
  for (const k of Object.keys(syncStore)) delete syncStore[k];
  for (const k of Object.keys(localStore)) delete localStore[k];
  for (const k of Object.keys(sessionStore)) delete sessionStore[k];
  bg._resetForTests();
}

test('Configuration validation rejects unsafe URLs and invalid languages', () => {
  assert.equal(bg.validateApiUrl('javascript:alert(1)'), bg.DEFAULT_API);
  assert.equal(bg.validateApiUrl('file:///etc/passwd'), bg.DEFAULT_API);
  assert.equal(bg.validateApiUrl('not a url'), bg.DEFAULT_API);
  assert.equal(bg.validateApiUrl('http://localhost:8010/v2/'), 'http://localhost:8010/v2');
  assert.equal(bg.isLocalUrl('http://localhost:8010/v2'), true);
  assert.equal(bg.isLocalUrl('http://127.0.0.1:8010/v2'), true);
  assert.equal(bg.isLocalUrl('https://api.languagetool.org/v2'), false);

  assert.equal(bg.validateLanguage('en-US'), 'en-US');
  assert.equal(bg.validateLanguage('auto'), 'auto');
  assert.equal(bg.validateLanguage('invalid language!!'), 'auto');

  const cfg = bg.validateConfig({ apiUrl: 'ftp://bad', language: '12345', picky: 'yes', disabledSites: ['a.com', 42] });
  assert.equal(cfg.apiUrl, bg.DEFAULT_API);
  assert.equal(cfg.language, 'auto');
  assert.equal(cfg.picky, false);
  assert.deepEqual(cfg.disabledSites, ['a.com']);
});

test('Large document truncation cuts cleanly at a word boundary <= MAX_CHARS', () => {
  const big = 'word '.repeat(5000); // 25,000 chars
  const cut = bg.truncateAtBoundary(big, bg.MAX_CHARS);
  assert.ok(cut.length <= bg.MAX_CHARS);
  assert.ok(cut.length > bg.MAX_CHARS - 10);
  // Should not end mid-word ("wor")
  assert.ok(/\s$/.test(cut) || cut.endsWith('word'));
});

test('Local LanguageTool server: checks text, caches with hashed keys, and survives service worker restart', async () => {
  resetStores();
  let serverHits = 0;

  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/v2/check') {
      serverHits++;
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          language: { name: 'English (US)', detectedLanguage: { name: 'English (US)' } },
          matches: [
            {
              offset: 4,
              length: 5,
              message: 'Use "doesn\'t"',
              shortMessage: 'Grammar',
              replacements: [{ value: "doesn't" }],
              rule: { id: 'HE_VERB_AGR', issueType: 'grammar', category: { id: 'GRAMMAR', name: 'Grammar' } },
            },
          ],
        }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    syncStore.apiUrl = `http://127.0.0.1:${port}/v2`;
    const sample = "She don't know what happened.";

    // 1st call hits local server
    const r1 = await bg.check({ text: sample, language: 'auto', picky: false }, 'tab1:0');
    assert.equal(serverHits, 1);
    assert.equal(r1.matches.length, 1);
    assert.equal(r1.language, 'English (US)');

    // 2nd identical call hits in-memory cache (0 additional network calls)
    const r2 = await bg.check({ text: sample, language: 'auto', picky: false }, 'tab1:0');
    assert.equal(serverHits, 1);
    assert.equal(r2.matches.length, 1);

    // Verify raw user text is NEVER stored as cache key in session storage
    const serializedSession = JSON.stringify(sessionStore);
    assert.ok(!serializedSession.includes(sample), 'Raw user text must not be stored in session cache keys');

    // Simulate MV3 service worker restart (clear memCache, keep chrome.storage.session)
    bg._resetForTests();
    const r3 = await bg.check({ text: sample, language: 'auto', picky: false }, 'tab1:0');
    assert.equal(serverHits, 1, 'Cache must survive MV3 service worker restart via chrome.storage.session');
    assert.equal(r3.matches.length, 1);
  } finally {
    server.close();
  }
});

test('Unavailable local server returns a clear local-server error message', async () => {
  resetStores();
  // Bind and immediately close an ephemeral port so nothing is listening
  const temp = http.createServer();
  await new Promise((r) => temp.listen(0, '127.0.0.1', r));
  const { port } = temp.address();
  await new Promise((r) => temp.close(r));

  syncStore.apiUrl = `http://127.0.0.1:${port}/v2`;
  await assert.rejects(
    () => bg.check({ text: 'Testing unavailable local server.', language: 'en-US', picky: false }, 'tab2:0'),
    /Could not reach your local LanguageTool server/
  );
});

test('Invalid API responses (non-JSON HTML, missing matches) and HTTP 429 rate limits are handled safely', async () => {
  resetStores();
  let mode = 'html';

  const server = http.createServer((req, res) => {
    if (mode === 'html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body>Captive portal</body></html>');
    } else if (mode === 'badjson') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true })); // missing matches array
    } else if (mode === '429') {
      res.writeHead(429, { 'Retry-After': '20' });
      res.end('Too Many Requests');
    }
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    syncStore.apiUrl = `http://127.0.0.1:${port}/v2`;

    mode = 'html';
    await assert.rejects(
      () => bg.check({ text: 'Check invalid HTML response.', language: 'en-US', picky: false }, 'tab3:0'),
      /invalid response/i
    );

    mode = 'badjson';
    await assert.rejects(
      () => bg.check({ text: 'Check unexpected payload.', language: 'en-US', picky: false }, 'tab3:0'),
      /unexpected payload/i
    );

    mode = '429';
    try {
      await bg.check({ text: 'Check rate limit handling.', language: 'en-US', picky: false }, 'tab3:0');
      assert.fail('Expected 429 rejection');
    } catch (err) {
      assert.match(err.message, /Rate limit reached/);
      assert.equal(err.retryAfterMs, 20000);
    }
  } finally {
    server.close();
  }
});

test('Superseded in-flight request for same sender is aborted cleanly', async () => {
  resetStores();
  const server = http.createServer((req, res) => {
    setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ language: { name: 'English (US)' }, matches: [] }));
      }
    }, 250);
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    syncStore.apiUrl = `http://127.0.0.1:${port}/v2`;
    const p1 = bg.check({ text: 'First slow request text.', language: 'en-US', picky: false }, 'tab4:0');
    await new Promise((r) => setTimeout(r, 30));
    const p2 = bg.check({ text: 'Second newer request text.', language: 'en-US', picky: false }, 'tab4:0');

    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1.aborted, true, 'Older superseded request should abort cleanly');
    assert.equal(r2.aborted, undefined);
    assert.deepEqual(r2.matches, []);
  } finally {
    server.close();
  }
});

test('Legacy credentials in chrome.storage.sync are migrated to chrome.storage.local', async () => {
  resetStores();
  syncStore.username = 'legacy@example.com';
  syncStore.apiKey = 'secret-key-123';

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ language: { name: 'English (US)' }, matches: [] }));
    });
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    syncStore.apiUrl = `http://127.0.0.1:${port}/v2`;
    await bg.check({ text: 'Check credential migration.', language: 'en-US', picky: false }, 'tab5:0');
    assert.equal(localStore.username, 'legacy@example.com');
    assert.equal(localStore.apiKey, 'secret-key-123');
    assert.equal(syncStore.username, undefined, 'Username should be removed from sync storage');
    assert.equal(syncStore.apiKey, undefined, 'API key should be removed from sync storage');
  } finally {
    server.close();
  }
});

test('Public LanguageTool API smoke test (https://api.languagetool.org/v2)', async () => {
  resetStores();
  syncStore.apiUrl = bg.DEFAULT_API;
  const res = await bg.check({ text: "She don't know what happened.", language: 'en-US', picky: false }, 'pub:0');
  assert.ok(Array.isArray(res.matches), 'Public LanguageTool should return matches array');
  assert.ok(res.matches.length >= 1, 'Public LanguageTool should detect error in test sentence');
});
