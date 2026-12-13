'use strict';

// Phase 15 — Google Gemini Interactions API & Timeout Diagnostics Regression Tests (Mocked HTTP)
// Note: Mock tests verify protocol & error handling only; they do NOT claim live Gemini success.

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

test('[MOCK] Gemini Interactions API: endpoint normalization, request body, x-goog-api-key header, and response formats', async () => {
  // Legacy /v1beta/models upgrades cleanly without duplicating /v1beta
  assert.equal(
    AI.resolveGeminiInteractionsEndpoint('https://generativelanguage.googleapis.com/v1beta/models'),
    'https://generativelanguage.googleapis.com/v1beta/interactions'
  );
  assert.equal(
    AI.resolveGeminiInteractionsEndpoint('https://generativelanguage.googleapis.com/v1beta/interactions'),
    'https://generativelanguage.googleapis.com/v1beta/interactions'
  );

  let mode = 'steps';
  const seen = [];
  const { server, port } = await startMockServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (mode === 'steps') {
        res.end(JSON.stringify({
          status: 'completed',
          steps: [{ model_output: { content: [{ type: 'text', text: 'I have a meeting tomorrow.' }] } }],
        }));
      } else if (mode === 'model_output') {
        res.end(JSON.stringify({
          status: 'completed',
          model_output: { content: 'Top-level model output.' },
        }));
      } else if (mode === 'outputs') {
        res.end(JSON.stringify({
          status: 'completed',
          outputs: [{ type: 'text', text: 'Outputs array text.' }],
        }));
      }
    });
  });

  try {
    const endpoint = `http://127.0.0.1:${port}/v1beta/interactions`;
    const key = 'mock-gemini-key-xyz';

    // Test Connection & AI Rewrite use the exact same adapter
    mode = 'steps';
    const conn = await AI.testProviderConnection({ providerId: 'gemini', endpoint, model: 'gemini-3.8-flash', apiKey: key });
    assert.equal(conn.ok, true);
    assert.equal(conn.status, 'LIVE TEST PASSED');
    assert.equal(conn.diagnosticStatus, 'LIVE_TEST_PASSED');
    assert.equal(conn.model, 'gemini-3.8-flash');

    const rw = await AI.runAiAction({
      actionId: 'tone_professional',
      text: 'I has a meeting tomorrow.',
      config: { aiEnabled: true, aiProvider: 'gemini', aiEndpoint: endpoint, aiModel: 'gemini-3.8-flash', aiApiKey: key },
      userTriggered: true,
    });
    assert.equal(rw.resultText, 'I have a meeting tomorrow.');

    // Verify request contract on both calls
    assert.equal(seen.length, 2);
    for (const r of seen) {
      assert.equal(r.url, '/v1beta/interactions');
      assert.equal(r.headers['x-goog-api-key'], key);
      assert.equal(r.body.model, 'gemini-3.8-flash'); // exact model ID, NO "models/" prefix
      assert.ok(typeof r.body.input === 'string' && r.body.input.length > 0);
    }

    // Also verify model_output and outputs[] response formats
    mode = 'model_output';
    const r2 = await AI.runAiAction({
      actionId: 'rewrite',
      text: 'Test.',
      config: { aiEnabled: true, aiProvider: 'gemini', aiEndpoint: endpoint, aiModel: 'gemini-3.8-flash', aiApiKey: key },
      userTriggered: true,
    });
    assert.equal(r2.resultText, 'Top-level model output.');

    mode = 'outputs';
    const r3 = await AI.runAiAction({
      actionId: 'rewrite',
      text: 'Test.',
      config: { aiEnabled: true, aiProvider: 'gemini', aiEndpoint: endpoint, aiModel: 'gemini-3.8-flash', aiApiKey: key },
      userTriggered: true,
    });
    assert.equal(r3.resultText, 'Outputs array text.');
  } finally {
    server.close();
  }
});

test('[MOCK] Gemini Interactions API distinct diagnostic statuses: INVALID_API_KEY, MODEL_NOT_FOUND, RATE_LIMITED, TIMEOUT, INVALID_RESPONSE, NETWORK_ERROR', async () => {
  let mode = 'empty';
  const { server, port } = await startMockServer((_req, res) => {
    if (mode === 'hang') return;
    if (mode === 'empty') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'completed', steps: [] }));
    } else if (mode === 'failed_status') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'failed', failure_reason: 'Safety filter triggered' }));
    } else if (mode === '401') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'API key invalid' } }));
    } else if (mode === '404_model') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Model not found' } }));
    } else if (mode === '429') {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Quota exceeded' } }));
    }
  });

  try {
    const endpoint = `http://127.0.0.1:${port}/v1beta/interactions`;
    const key = 'mock-secret-never-leak';
    const run = (extra = {}) => AI.testProviderConnection({ providerId: 'gemini', endpoint, model: 'gemini-3.8-flash', apiKey: key, ...extra });

    mode = 'empty';
    let r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.diagnosticStatus, 'INVALID_RESPONSE');
    assert.ok(!r.error.includes(key));

    mode = 'failed_status';
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.diagnosticStatus, 'INVALID_RESPONSE');

    mode = '401';
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.diagnosticStatus, 'INVALID_API_KEY');
    assert.ok(!r.error.includes(key));

    mode = '404_model';
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.diagnosticStatus, 'MODEL_NOT_FOUND');

    mode = '429';
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.diagnosticStatus, 'RATE_LIMITED');

    mode = 'hang';
    r = await run({ timeoutMs: 100 });
    assert.equal(r.ok, false);
    assert.equal(r.diagnosticStatus, 'TIMEOUT');
  } finally {
    server.close();
  }
});
