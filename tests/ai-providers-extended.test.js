'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const AI = require('../ai-provider.js');

function startMockServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

test('All 9 providers (existing + 5 new) are registered with official HTTPS endpoints and free-tier notes', () => {
  const expected = [
    'ollama', 'openai-compatible', 'anthropic', 'gemini',
    'groq', 'openrouter', 'nvidia', 'cohere', 'sambanova',
  ];
  const registered = AI.listProviders();
  for (const id of expected) {
    assert.ok(registered.includes(id), `Missing registered provider: ${id}`);
    assert.ok(AI.PROVIDER_PRESETS[id], `Missing preset: ${id}`);
    assert.ok(typeof AI.PROVIDER_PRESETS[id].freeTier === 'string' && AI.PROVIDER_PRESETS[id].freeTier.length > 0);
  }
  assert.equal(AI.PROVIDER_PRESETS.groq.endpoint, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(AI.PROVIDER_PRESETS.openrouter.endpoint, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(AI.PROVIDER_PRESETS.nvidia.endpoint, 'https://integrate.api.nvidia.com/v1/chat/completions');
  assert.equal(AI.PROVIDER_PRESETS.cohere.endpoint, 'https://api.cohere.com/v2/chat');
  assert.equal(AI.PROVIDER_PRESETS.sambanova.endpoint, 'https://api.sambanova.ai/v1/chat/completions');
});

for (const [providerId, expectedHeaderKey] of [
  ['groq', null],
  ['openrouter', 'x-title'],
  ['nvidia', null],
  ['sambanova', null],
]) {
  test(`${providerId} (mocked HTTP): request format, Bearer auth, parsing, 401, 404 invalid model, 429 rate limit`, async () => {
    let mode = 'ok';
    let lastHeaders = {};
    let lastBody = null;

    const { server, port } = await startMockServer((req, res) => {
      lastHeaders = req.headers;
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        lastBody = JSON.parse(body);
        if (mode === '401') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Invalid API key' } }));
          return;
        }
        if (mode === '404') {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Model not found' } }));
          return;
        }
        if (mode === '429') {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Rate limit exceeded' } }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          choices: [{ message: { role: 'assistant', content: `${providerId} rewritten sentence.` } }],
        }));
      });
    });

    try {
      const endpoint = `http://127.0.0.1:${port}/v1/chat/completions`;
      const baseCfg = {
        aiEnabled: true,
        aiProvider: providerId,
        aiEndpoint: endpoint,
        aiModel: AI.PROVIDER_PRESETS[providerId].model,
        aiApiKey: `test-${providerId}-key`,
      };

      // Missing API key rejected before network call
      await assert.rejects(
        () => AI.runAiAction({ actionId: 'rewrite', text: 'Test text.', config: { ...baseCfg, aiApiKey: '' }, userTriggered: true }),
        /API key is required/i
      );

      // Valid request & response parsing
      const ok = await AI.runAiAction({ actionId: 'rewrite', text: 'Test text.', config: baseCfg, userTriggered: true });
      assert.equal(ok.resultText, `${providerId} rewritten sentence.`);
      assert.equal(ok.provider, providerId);
      assert.equal(lastHeaders.authorization, `Bearer test-${providerId}-key`);
      if (expectedHeaderKey) assert.equal(lastHeaders[expectedHeaderKey], 'WriteRight');
      assert.equal(lastBody.model, AI.PROVIDER_PRESETS[providerId].model);
      assert.equal(lastBody.messages.length, 2);

      // 401 auth error (no key leak)
      mode = '401';
      await assert.rejects(
        () => AI.runAiAction({ actionId: 'rewrite', text: 'Test text.', config: baseCfg, userTriggered: true }),
        (err) => {
          assert.match(err.message, /authentication failed \(401\)/i);
          assert.ok(!err.message.includes(`test-${providerId}-key`));
          return true;
        }
      );

      // 404 invalid model
      mode = '404';
      await assert.rejects(
        () => AI.runAiAction({ actionId: 'rewrite', text: 'Test text.', config: { ...baseCfg, aiModel: 'bad-model' }, userTriggered: true }),
        /not found \(404\)/i
      );

      // 429 rate limit
      mode = '429';
      await assert.rejects(
        () => AI.runAiAction({ actionId: 'rewrite', text: 'Test text.', config: baseCfg, userTriggered: true }),
        /rate limit reached \(429\)/i
      );
    } finally {
      server.close();
    }
  });
}

test('Cohere v2 Chat API (mocked HTTP): request format, Bearer auth, content[] parsing, 401, 404, 429', async () => {
  let mode = 'ok';
  let lastHeaders = {};
  let lastBody = null;

  const { server, port } = await startMockServer((req, res) => {
    lastHeaders = req.headers;
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      lastBody = JSON.parse(body);
      if (mode === '401') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'invalid api token' }));
        return;
      }
      if (mode === '404') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'model not found' }));
        return;
      }
      if (mode === '429') {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'trial rate limit exceeded' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        message: { role: 'assistant', content: [{ type: 'text', text: 'Cohere polished output.' }] },
      }));
    });
  });

  try {
    const endpoint = `http://127.0.0.1:${port}/v2/chat`;
    const cfg = {
      aiEnabled: true,
      aiProvider: 'cohere',
      aiEndpoint: endpoint,
      aiModel: 'command-r-08-2024',
      aiApiKey: 'test-cohere-key',
    };

    const ok = await AI.runAiAction({ actionId: 'clarity', text: 'Make this clear.', config: cfg, userTriggered: true });
    assert.equal(ok.resultText, 'Cohere polished output.');
    assert.equal(ok.provider, 'cohere');
    assert.equal(lastHeaders.authorization, 'Bearer test-cohere-key');
    assert.equal(lastBody.model, 'command-r-08-2024');
    assert.equal(lastBody.messages.length, 2);

    mode = '401';
    await assert.rejects(() => AI.runAiAction({ actionId: 'clarity', text: 'x.', config: cfg, userTriggered: true }), /401/);

    mode = '404';
    await assert.rejects(() => AI.runAiAction({ actionId: 'clarity', text: 'x.', config: cfg, userTriggered: true }), /404/);

    mode = '429';
    await assert.rejects(() => AI.runAiAction({ actionId: 'clarity', text: 'x.', config: cfg, userTriggered: true }), /429/);
  } finally {
    server.close();
  }
});

test('Test Connection button helper reports ok + latencyMs on success and clear error on failure', async () => {
  const { server, port } = await startMockServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'OK' } }] }));
  });

  try {
    const good = await AI.testProviderConnection({
      providerId: 'groq',
      endpoint: `http://127.0.0.1:${port}/v1/chat/completions`,
      model: 'llama-3.3-70b-versatile',
      apiKey: 'dummy-key',
    });
    assert.equal(good.ok, true);
    assert.equal(good.provider, 'groq');
    assert.equal(typeof good.latencyMs, 'number');

    const bad = await AI.testProviderConnection({
      providerId: 'groq',
      endpoint: `http://127.0.0.1:${port}/v1/chat/completions`,
      model: 'llama-3.3-70b-versatile',
      apiKey: '',
    });
    assert.equal(bad.ok, false);
    assert.equal(bad.status, 'NOT CONFIGURED');
    assert.match(bad.error, /NOT CONFIGURED — API key required for live testing\./);
  } finally {
    server.close();
  }
});

test('Provider fallback NEVER triggers without user consent, and works only when aiAllowFallback is true', async () => {
  let fallbackHits = 0;
  const { server: badServer, port: badPort } = await startMockServer((_req, res) => {
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Rate limited' } }));
  });
  const { server: goodServer, port: goodPort } = await startMockServer((_req, res) => {
    fallbackHits++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Fallback succeeded.' } }] }));
  });

  try {
    const baseCfg = {
      aiEnabled: true,
      aiProvider: 'groq',
      aiEndpoint: `http://127.0.0.1:${badPort}/v1/chat/completions`,
      aiModel: 'llama-3.3-70b-versatile',
      aiApiKey: 'k1',
      fallbackProviders: [
        { id: 'sambanova', enabled: true, endpoint: `http://127.0.0.1:${goodPort}/v1/chat/completions`, model: 'Meta-Llama-3.3-70B-Instruct', apiKey: 'k2' },
      ],
    };

    // With aiAllowFallback: false (default), must NOT call fallback
    await assert.rejects(
      () => AI.runAiAction({ actionId: 'rewrite', text: 'Test.', config: { ...baseCfg, aiAllowFallback: false }, userTriggered: true }),
      /429/
    );
    assert.equal(fallbackHits, 0, 'Must never switch providers without user consent');

    // With aiAllowFallback: true, fallback is used cleanly
    const res = await AI.runAiAction({ actionId: 'rewrite', text: 'Test.', config: { ...baseCfg, aiAllowFallback: true }, userTriggered: true });
    assert.equal(fallbackHits, 1);
    assert.equal(res.provider, 'sambanova');
    assert.equal(res.fallbackUsed, true);
    assert.equal(res.resultText, 'Fallback succeeded.');
  } finally {
    badServer.close();
    goodServer.close();
  }
});
