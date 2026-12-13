'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const AI = require('../ai-provider.js');

function startMockGroqServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => handler(req, res, body));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test('[MOCK] Groq endpoint construction normalizes base URL and prevents duplicate paths', () => {
  assert.equal(AI.PROVIDER_PRESETS.groq.baseUrl, 'https://api.groq.com/openai/v1');
  assert.equal(AI.PROVIDER_PRESETS.groq.endpoint, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(AI.PROVIDER_PRESETS.groq.model, 'openai/gpt-oss-120b');

  // Base URL (with or without trailing slash) resolves to /chat/completions
  assert.equal(
    AI.resolveChatCompletionsEndpoint('https://api.groq.com/openai/v1', AI.PROVIDER_PRESETS.groq.endpoint),
    'https://api.groq.com/openai/v1/chat/completions'
  );
  assert.equal(
    AI.resolveChatCompletionsEndpoint('https://api.groq.com/openai/v1/', AI.PROVIDER_PRESETS.groq.endpoint),
    'https://api.groq.com/openai/v1/chat/completions'
  );

  // Full endpoint is preserved without duplicating /chat/completions
  assert.equal(
    AI.resolveChatCompletionsEndpoint('https://api.groq.com/openai/v1/chat/completions', AI.PROVIDER_PRESETS.groq.endpoint),
    'https://api.groq.com/openai/v1/chat/completions'
  );

  // Accidental duplicate segments are collapsed cleanly
  assert.equal(
    AI.resolveChatCompletionsEndpoint(
      'https://api.groq.com/openai/v1/chat/completions/chat/completions',
      AI.PROVIDER_PRESETS.groq.endpoint
    ),
    'https://api.groq.com/openai/v1/chat/completions'
  );
  assert.equal(
    AI.resolveChatCompletionsEndpoint(
      'https://api.groq.com/openai/v1/openai/v1/chat/completions',
      AI.PROVIDER_PRESETS.groq.endpoint
    ),
    'https://api.groq.com/openai/v1/chat/completions'
  );
});

test('[MOCK] Groq Test Connection and AI Rewriting use identical endpoint, model (openai/ prefix), auth, and stream:false', async () => {
  const captured = [];
  const { server, baseUrl } = await startMockGroqServer((req, res, body) => {
    const parsed = JSON.parse(body);
    captured.push({ url: req.url, method: req.method, auth: req.headers.authorization, ct: req.headers['content-type'], body: parsed });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Improved sentence.' } }],
    }));
  });

  try {
    // Pass base URL only (ending in /openai/v1) to verify normalization appends /chat/completions once
    const groqBase = `${baseUrl}/openai/v1`;
    const testRes = await AI.testProviderConnection({
      providerId: 'groq',
      endpoint: groqBase,
      model: 'openai/gpt-oss-120b',
      apiKey: 'mock-groq-key-not-real',
    });

    assert.equal(testRes.ok, true);
    assert.equal(testRes.httpStatus, 200);
    assert.equal(testRes.model, 'openai/gpt-oss-120b');
    assert.equal(testRes.endpoint, `${baseUrl}/openai/v1/chat/completions`);

    const rewriteRes = await AI.runAiAction({
      actionId: 'rewrite',
      text: 'This sentence needs work.',
      userTriggered: true,
      config: {
        aiEnabled: true,
        aiProvider: 'groq',
        aiEndpoint: groqBase,
        aiModel: 'openai/gpt-oss-120b',
        aiApiKey: 'mock-groq-key-not-real',
      },
    });

    assert.equal(rewriteRes.resultText, 'Improved sentence.');
    assert.equal(rewriteRes.model, 'openai/gpt-oss-120b');
    assert.equal(captured.length, 2);

    for (const req of captured) {
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/openai/v1/chat/completions');
      assert.equal(req.auth, 'Bearer mock-groq-key-not-real');
      assert.equal(req.ct, 'application/json');
      assert.equal(req.body.model, 'openai/gpt-oss-120b');
      assert.equal(req.body.stream, false);
    }
  } finally {
    server.close();
  }
});

test('[MOCK] Groq HTTP 404, invalid model, and HTTP 401 return safe diagnostics without leaking API keys', async () => {
  let mode = '404-endpoint';
  const { server, baseUrl } = await startMockGroqServer((req, res) => {
    if (mode === '404-endpoint') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Unknown route; Bearer gsk_secret1234567890 should be redacted' } }));
      return;
    }
    if (mode === '404-model') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'The model `bad/model-id` does not exist.' } }));
      return;
    }
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Invalid API Key' } }));
  });

  try {
    // 1. 404 endpoint not found includes actual endpoint, model, status, and redacts any echoed key
    mode = '404-endpoint';
    const r404 = await AI.testProviderConnection({
      providerId: 'groq',
      endpoint: `${baseUrl}/openai/v1`,
      model: 'openai/gpt-oss-120b',
      apiKey: 'gsk_secret1234567890',
    });
    assert.equal(r404.ok, false);
    assert.equal(r404.httpStatus, 404);
    assert.equal(r404.endpoint, `${baseUrl}/openai/v1/chat/completions`);
    assert.equal(r404.model, 'openai/gpt-oss-120b');
    assert.ok(r404.error.includes('404'));
    assert.ok(r404.error.includes('/openai/v1/chat/completions'));
    assert.ok(r404.error.includes('openai/gpt-oss-120b'));
    assert.ok(!r404.error.includes('gsk_secret1234567890'), 'API key must NEVER appear in diagnostics');

    // 2. 404 invalid model
    mode = '404-model';
    const rModel = await AI.testProviderConnection({
      providerId: 'groq',
      endpoint: `${baseUrl}/openai/v1/chat/completions`,
      model: 'bad/model-id',
      apiKey: 'mock-groq-key-not-real',
    });
    assert.equal(rModel.ok, false);
    assert.equal(rModel.httpStatus, 404);
    assert.equal(rModel.diagnosticStatus, 'MODEL_NOT_FOUND');
    assert.ok(rModel.error.includes('bad/model-id'));

    // 3. 401 invalid API key
    mode = '401';
    const r401 = await AI.testProviderConnection({
      providerId: 'groq',
      endpoint: `${baseUrl}/openai/v1/chat/completions`,
      model: 'openai/gpt-oss-120b',
      apiKey: 'mock-bad-key',
    });
    assert.equal(r401.ok, false);
    assert.equal(r401.httpStatus, 401);
    assert.equal(r401.diagnosticStatus, 'INVALID_API_KEY');
  } finally {
    server.close();
  }
});

test('[MOCK] Background saved settings persist across reload and are shared by Test Connection and AI rewriting', async () => {
  const seenModels = [];
  const seenUrls = [];
  const { server, baseUrl } = await startMockGroqServer((req, res, body) => {
    const parsed = JSON.parse(body);
    seenModels.push(parsed.model);
    seenUrls.push(req.url);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'OK' } }],
    }));
  });

  try {
    const syncStore = {
      aiEnabled: true,
      aiProvider: 'groq',
      aiEndpoint: `${baseUrl}/openai/v1`,
      aiModel: 'openai/gpt-oss-120b',
      aiProviders: {
        groq: { enabled: true, endpoint: `${baseUrl}/openai/v1`, model: 'openai/gpt-oss-120b' },
      },
    };
    const localStore = {
      aiApiKey: 'mock-groq-key-not-real',
      aiApiKeys: { groq: 'mock-groq-key-not-real' },
    };

    const loadBg = () => {
      const code = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
      const ctx = {
        console,
        fetch,
        URL,
        URLSearchParams,
        AbortController,
        setTimeout,
        clearTimeout,
        TextEncoder,
        crypto,
        importScripts: () => {},
        globalThis: {},
        chrome: {
          storage: {
            sync: {
              get: async (defs) => ({ ...defs, ...syncStore }),
              set: async (vals) => Object.assign(syncStore, vals),
              remove: async () => {},
            },
            local: {
              get: async (defs) => ({ ...defs, ...localStore }),
              set: async (vals) => Object.assign(localStore, vals),
            },
            session: { get: async () => ({}), set: async () => {}, remove: async () => {} },
          },
          runtime: { id: 'test-ext', onInstalled: { addListener: () => {} }, onMessage: { addListener: () => {} } },
        },
        module: { exports: {} },
        exports: {},
      };
      ctx.globalThis = ctx;
      ctx.WriteRightAI = AI;
      vm.runInNewContext(code, ctx);
      return ctx.module.exports;
    };

    // Simulate reload: fresh background service worker instance reads persisted storage
    const bg = loadBg();
    const cfg = await bg.loadAiConfig();
    assert.equal(cfg.aiProvider, 'groq');
    assert.equal(cfg.aiEndpoint, `${baseUrl}/openai/v1`);
    assert.equal(cfg.aiModel, 'openai/gpt-oss-120b');

    // Test Connection without overriding endpoint/model uses the exact persisted config
    const conn = await bg.testAiConnection({ providerId: 'groq' });
    assert.equal(conn.ok, true);
    assert.equal(conn.model, 'openai/gpt-oss-120b');

    // Actual AI rewrite uses the exact same persisted config
    const rewrite = await bg.runAi({ actionId: 'rewrite', text: 'Test input text.', userTriggered: true });
    assert.equal(rewrite.resultText, 'OK');
    assert.deepEqual(seenModels, ['openai/gpt-oss-120b', 'openai/gpt-oss-120b']);
    assert.deepEqual(seenUrls, ['/openai/v1/chat/completions', '/openai/v1/chat/completions']);
  } finally {
    server.close();
  }
});
