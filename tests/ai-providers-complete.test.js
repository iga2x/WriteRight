'use strict';

// Phase 11 — Complete Offline Mock Verification Suite for ALL AI Providers
// Requires NO API keys and NO internet connection.
// Note: Passing these mock tests verifies adapter logic & schemas ONLY;
// it does NOT claim that any live cloud or local provider connection succeeded.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const AI = require('../ai-provider.js');

const ALL_PROVIDERS = [
  { id: 'gemini', requiresKey: true, authHeader: 'x-goog-api-key', pathSuffix: '/v1beta/interactions', mockOk: () => ({ status: 'completed', steps: [{ model_output: { content: [{ text: 'OK' }] } }] }) },
  { id: 'groq', requiresKey: true, authHeader: 'authorization', pathSuffix: '/openai/v1/chat/completions', mockOk: () => ({ choices: [{ message: { content: 'OK' } }] }) },
  { id: 'openrouter', requiresKey: true, authHeader: 'authorization', pathSuffix: '/api/v1/chat/completions', mockOk: () => ({ choices: [{ message: { content: 'OK' } }] }) },
  { id: 'cohere', requiresKey: true, authHeader: 'authorization', pathSuffix: '/v2/chat', mockOk: () => ({ message: { content: [{ type: 'text', text: 'OK' }] } }) },
  { id: 'sambanova', requiresKey: true, authHeader: 'authorization', pathSuffix: '/v1/chat/completions', mockOk: () => ({ choices: [{ message: { content: 'OK' } }] }) },
  { id: 'nvidia', requiresKey: true, authHeader: 'authorization', pathSuffix: '/v1/chat/completions', mockOk: () => ({ choices: [{ message: { content: 'OK' } }] }) },
  { id: 'ollama', requiresKey: false, authHeader: null, pathSuffix: '/api/chat', mockOk: () => ({ message: { content: 'OK' } }) },
  { id: 'lmstudio', requiresKey: false, authHeader: null, pathSuffix: '/v1/chat/completions', mockOk: () => ({ choices: [{ message: { content: 'OK' } }] }) },
  { id: 'openai-compatible', requiresKey: false, authHeader: null, pathSuffix: '/v1/chat/completions', mockOk: () => ({ choices: [{ message: { content: 'OK' } }] }) },
  { id: 'anthropic', requiresKey: true, authHeader: 'x-api-key', pathSuffix: '/v1/messages', mockOk: () => ({ content: [{ type: 'text', text: 'OK' }] }) },
];

function startMockServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function getClosedPort() {
  const s = http.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

for (const p of ALL_PROVIDERS) {
  test(`[MOCK] ${p.id}: registration, config, auth, model handling, parsing, HTTP 400/401/403/404/429/500, invalid JSON, malformed, empty model, missing key, timeout, network failure`, async () => {
    // 1. Provider registration & preset
    assert.ok(AI.listProviders().includes(p.id), `${p.id} must be registered`);
    const preset = AI.PROVIDER_PRESETS[p.id];
    assert.ok(preset && preset.endpoint && preset.model);

    // 2. Missing API key returns NOT CONFIGURED for cloud providers
    if (p.requiresKey) {
      const noKey = await AI.testProviderConnection({
        providerId: p.id,
        endpoint: preset.endpoint,
        model: preset.model,
        apiKey: '',
      });
      assert.equal(noKey.ok, false);
      assert.equal(noKey.status, 'NOT CONFIGURED');
      assert.equal(noKey.error, 'NOT CONFIGURED — API key required for live testing.');
    }

    // 3. Config validation rejects remote HTTP
    assert.equal(AI.validateEndpoint('http://remote.example.com/v1/chat', ''), null);

    let mode = 'ok';
    let lastReq = null;
    const { server, port } = await startMockServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        lastReq = { url: req.url, headers: req.headers, body: body ? JSON.parse(body) : null };
        if (mode === 'hang') return; // never responds -> triggers timeout
        if (mode === 'invalid_json') {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end('<html>Not JSON</html>');
          return;
        }
        if (mode === 'malformed') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ unexpected: true }));
          return;
        }
        if (typeof mode === 'number') {
          res.writeHead(mode, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: `Simulated HTTP ${mode}` } }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(p.mockOk()));
      });
    });

    try {
      const endpoint = `http://127.0.0.1:${port}${p.pathSuffix}`;
      const testKey = `mock-secret-key-${p.id}`;
      const customModel = p.id === 'gemini' ? 'gemini-3.8-flash' : 'custom-test-model-1';

      // 4. Empty model ID rejected cleanly
      const emptyModelRes = await AI.testProviderConnection({
        providerId: p.id,
        endpoint,
        model: '   ',
        apiKey: testKey,
      });
      assert.equal(emptyModelRes.ok, false);
      assert.equal(emptyModelRes.status, 'FAILED');
      assert.match(emptyModelRes.error, /Model ID is required/i);

      // 5. Successful response parsing + endpoint + auth header + verbatim model ID
      mode = 'ok';
      const okRes = await AI.testProviderConnection({
        providerId: p.id,
        endpoint,
        model: customModel,
        apiKey: testKey,
      });
      assert.equal(okRes.ok, true);
      assert.equal(okRes.status, 'LIVE TEST PASSED');
      assert.equal(okRes.model, customModel);
      assert.ok(typeof okRes.testedAt === 'string' && okRes.testedAt.length > 10);

      if (p.id === 'gemini') {
        assert.equal(lastReq.url, '/v1beta/interactions');
        assert.equal(lastReq.body.model, customModel);
        assert.equal(lastReq.headers['x-goog-api-key'], testKey);
        assert.ok(!lastReq.url.includes(testKey));
      } else {
        assert.equal(lastReq.body.model, customModel);
      }
      if (p.authHeader === 'authorization') {
        assert.equal(lastReq.headers.authorization, `Bearer ${testKey}`);
      } else if (p.authHeader === 'x-api-key') {
        assert.equal(lastReq.headers['x-api-key'], testKey);
      }
      if (p.id === 'openrouter') {
        assert.equal(lastReq.headers['x-title'], 'WriteRight');
      }

      // 6. HTTP 400, 401, 403, 404, 429, 500
      for (const code of [400, 401, 403, 404, 429, 500]) {
        mode = code;
        const errRes = await AI.testProviderConnection({
          providerId: p.id,
          endpoint,
          model: customModel,
          apiKey: testKey,
        });
        assert.equal(errRes.ok, false);
        assert.equal(errRes.status, code === 429 ? 'RATE LIMITED' : 'FAILED', `Unexpected status for HTTP ${code} on ${p.id}`);
        assert.ok(!errRes.error.includes(testKey), 'API key must NEVER leak in error message');
      }

      // 7. Invalid JSON response
      mode = 'invalid_json';
      const badJson = await AI.testProviderConnection({ providerId: p.id, endpoint, model: customModel, apiKey: testKey });
      assert.equal(badJson.ok, false);
      assert.equal(badJson.status, 'FAILED');

      // 8. Malformed JSON response
      mode = 'malformed';
      const mal = await AI.testProviderConnection({ providerId: p.id, endpoint, model: customModel, apiKey: testKey });
      assert.equal(mal.ok, false);
      assert.equal(mal.status, 'FAILED');

      // 9. Timeout / cancellation
      mode = 'hang';
      const timedOut = await AI.testProviderConnection({
        providerId: p.id,
        endpoint,
        model: customModel,
        apiKey: testKey,
        timeoutMs: 100,
      });
      assert.equal(timedOut.ok, false);
      assert.equal(timedOut.status, 'UNAVAILABLE');
      assert.match(timedOut.error, /timed out/i);

      // 10. Network failure (closed port)
      const closedPort = await getClosedPort();
      const netFail = await AI.testProviderConnection({
        providerId: p.id,
        endpoint: `http://127.0.0.1:${closedPort}${p.pathSuffix}`,
        model: customModel,
        apiKey: testKey,
      });
      assert.equal(netFail.ok, false);
      assert.equal(netFail.status, 'UNAVAILABLE');
    } finally {
      server.close();
    }
  });
}

test('[MOCK] Local model listing works for Ollama (/api/tags) and LM Studio (/v1/models) and reports UNAVAILABLE when offline', async () => {
  const { server: olServer, port: olPort } = await startMockServer((req, res) => {
    assert.equal(req.url, '/api/tags');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ models: [{ name: 'llama3.2:latest' }, { name: 'mistral:7b' }] }));
  });
  const { server: lmServer, port: lmPort } = await startMockServer((req, res) => {
    assert.equal(req.url, '/v1/models');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'llama-3.2-3b-instruct' }] }));
  });

  try {
    const olRes = await AI.listLocalModels({ providerId: 'ollama', endpoint: `http://127.0.0.1:${olPort}/api/chat` });
    assert.equal(olRes.ok, true);
    assert.deepEqual(olRes.models, ['llama3.2:latest', 'mistral:7b']);

    const lmRes = await AI.listLocalModels({ providerId: 'lmstudio', endpoint: `http://127.0.0.1:${lmPort}/v1/chat/completions` });
    assert.equal(lmRes.ok, true);
    assert.deepEqual(lmRes.models, ['llama-3.2-3b-instruct']);

    const closed = await getClosedPort();
    const downRes = await AI.listLocalModels({ providerId: 'ollama', endpoint: `http://127.0.0.1:${closed}/api/chat` });
    assert.equal(downRes.ok, false);
    assert.equal(downRes.status, 'UNAVAILABLE');
  } finally {
    olServer.close();
    lmServer.close();
  }
});

test('[MOCK] Gemini never silently switches configured model IDs', async () => {
  let seenModel = '';
  const { server, port } = await startMockServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seenModel = JSON.parse(body).model;
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'model gemini-2.0-flash is no longer available' } }));
    });
  });
  try {
    const res = await AI.testProviderConnection({
      providerId: 'gemini',
      endpoint: `http://127.0.0.1:${port}/v1beta/interactions`,
      model: 'gemini-2.0-flash',
      apiKey: 'mock-key',
    });
    assert.equal(seenModel, 'gemini-2.0-flash');
    assert.equal(res.ok, false);
    assert.equal(res.status, 'FAILED');
    assert.equal(res.diagnosticStatus, 'MODEL_NOT_FOUND');
  } finally {
    server.close();
  }
});
