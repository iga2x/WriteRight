'use strict';

// Gemini Provider Diagnostic & Reliability Tests (Mocked HTTP)
// Distinguishes offline mocked verification from real live Google Gemini API calls.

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

test('[MOCK] Gemini Interactions API sends store:false, exact model ID, x-goog-api-key, and synthetic "Reply with exactly OK." on Test Connection', async () => {
  let captured = null;
  const { server, port } = await startMockServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      captured = { method: req.method, url: req.url, headers: req.headers, body: JSON.parse(body) };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'completed', outputs: [{ type: 'text', text: 'OK' }] }));
    });
  });

  try {
    const res = await AI.testProviderConnection({
      providerId: 'gemini',
      endpoint: `http://127.0.0.1:${port}/v1beta/interactions`,
      model: 'gemini-3.8-flash',
      apiKey: 'mock-gem-secret-99',
    });
    assert.equal(res.ok, true);
    assert.equal(res.status, 'LIVE TEST PASSED');
    assert.equal(res.diagnosticStatus, 'LIVE_TEST_PASSED');
    assert.equal(res.httpStatus, 200);
    assert.equal(typeof res.latencyMs, 'number');
    assert.equal(captured.method, 'POST');
    assert.equal(captured.url, '/v1beta/interactions');
    assert.equal(captured.headers['x-goog-api-key'], 'mock-gem-secret-99');
    assert.equal(captured.body.model, 'gemini-3.8-flash');
    assert.equal(captured.body.store, false, 'Privacy: store:false must be set on Gemini Interactions requests');
    assert.equal(captured.body.input, 'Reply with OK');
    assert.deepEqual(captured.body.generation_config, { thinking_level: 'low', max_output_tokens: 1024 });
  } finally {
    server.close();
  }
});

test('[MOCK] Gemini Interactions parser extracts step.type==="model_output", ignores "thought" blocks, supports outputs[]/candidates[] fallbacks, and reports schema diagnostics on empty HTTP 200', () => {
  // 1. Current Interactions API steps[] with thought + model_output
  const t1 = AI.parseGeminiInteractionsResponse({
    status: 'completed',
    steps: [
      { type: 'thought', content: [{ type: 'text', text: 'Internal thinking should be ignored.' }] },
      { type: 'model_output', content: [{ type: 'thought', text: 'Hidden thought part' }, { type: 'text', text: 'OK' }] },
    ],
  }, { model: 'gemini-3.8-flash' });
  assert.equal(t1, 'OK');

  // 2. Fallback outputs[] ignoring thought blocks
  const t2 = AI.parseGeminiInteractionsResponse({
    status: 'completed',
    outputs: [
      { type: 'thought', text: 'Thinking...' },
      { type: 'text', text: 'Final answer.' },
    ],
  }, { model: 'gemini-3.8-flash' });
  assert.equal(t2, 'Final answer.');

  // 3. Backward-compatible candidates[] fallback ignoring thought parts
  const t3 = AI.parseGeminiInteractionsResponse({
    candidates: [
      { content: { parts: [{ thought: true, text: 'Internal' }, { text: 'Legacy fallback text.' }] } },
    ],
  }, { model: 'gemini-3.8-flash' });
  assert.equal(t3, 'Legacy fallback text.');

  // 4. Empty HTTP 200 surfaces safe structural diagnostics (keys & stepTypes)
  assert.throws(
    () => AI.parseGeminiInteractionsResponse({
      id: 'int_123',
      status: 'completed',
      steps: [{ type: 'thought', content: [{ type: 'text', text: 'Only thought' }] }],
    }, { model: 'gemini-3.8-flash' }),
    (err) => {
      assert.match(err.message, /keys=\[id, status, steps\]/);
      assert.match(err.message, /stepTypes=\[thought\]/);
      assert.ok(!err.message.includes('Only thought'), 'Must not leak raw thought text in diagnostics');
      return true;
    }
  );
});

test('[MOCK] Gemini bounded 503 retry recovers on transient spike and stops after 1 retry on persistent 503', async () => {
  let hits = 0;
  let succeedOnSecond = true;

  const { server, port } = await startMockServer((_req, res) => {
    hits++;
    if (succeedOnSecond && hits === 2) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'completed', outputs: [{ type: 'text', text: 'OK' }] }));
      return;
    }
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'gemini-3.8-flash is currently experiencing high demand' } }));
  });

  try {
    const endpoint = `http://127.0.0.1:${port}/v1beta/interactions`;

    // 1. Transient 503 -> succeeds on single bounded retry
    hits = 0;
    succeedOnSecond = true;
    const recovered = await AI.testProviderConnection({
      providerId: 'gemini',
      endpoint,
      model: 'gemini-3.8-flash',
      apiKey: 'mock-key',
      retryDelayMs: 15,
    });
    assert.equal(recovered.ok, true);
    assert.equal(hits, 2);

    // 2. Persistent 503 -> stops after exactly 2 total attempts (1 initial + 1 retry)
    hits = 0;
    succeedOnSecond = false;
    const down = await AI.testProviderConnection({
      providerId: 'gemini',
      endpoint,
      model: 'gemini-3.8-flash',
      apiKey: 'mock-key',
      retryDelayMs: 15,
    });
    assert.equal(down.ok, false);
    assert.equal(hits, 2, 'Must stop after 1 bounded retry (no uncontrolled retries)');
    assert.equal(down.status, 'UNAVAILABLE');
    assert.equal(down.httpStatus, 503);
    assert.equal(typeof down.latencyMs, 'number');
    assert.match(down.error, /temporarily unavailable due to high demand \(HTTP 503\)/i);
  } finally {
    server.close();
  }
});

test('[MOCK] Gemini handles HTTP 400/401/403/404/429 without retrying, plus explicit AbortController cancel, timeout, invalid JSON, and empty response', async () => {
  let mode = 400;
  let hits = 0;

  const { server, port } = await startMockServer((_req, res) => {
    hits++;
    if (mode === 'hang') return;
    if (mode === 'bad_json') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>Proxy</html>');
      return;
    }
    if (mode === 'empty') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'completed', outputs: [] }));
      return;
    }
    res.writeHead(mode, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: mode === 404 ? 'Model not found' : `Error ${mode}` } }));
  });

  try {
    const endpoint = `http://127.0.0.1:${port}/v1beta/interactions`;
    const key = 'mock-never-leak-key';

    // Non-retryable HTTP errors must NOT retry (hits === 1)
    for (const [code, expectedDiag] of [
      [400, 'INVALID_RESPONSE'],
      [401, 'INVALID_API_KEY'],
      [403, 'INVALID_API_KEY'],
      [404, 'MODEL_NOT_FOUND'],
      [429, 'RATE_LIMITED'],
    ]) {
      hits = 0;
      mode = code;
      const r = await AI.testProviderConnection({ providerId: 'gemini', endpoint, model: 'gemini-3.8-flash', apiKey: key, retryDelayMs: 10 });
      assert.equal(r.ok, false);
      assert.equal(hits, 1, `HTTP ${code} must not retry`);
      assert.equal(r.httpStatus, code);
      assert.equal(r.diagnosticStatus, expectedDiag);
      assert.ok(!r.error.includes(key));
    }

    // Invalid JSON & empty response
    mode = 'bad_json';
    let r = await AI.testProviderConnection({ providerId: 'gemini', endpoint, model: 'gemini-3.8-flash', apiKey: key });
    assert.equal(r.diagnosticStatus, 'INVALID_RESPONSE');

    mode = 'empty';
    r = await AI.testProviderConnection({ providerId: 'gemini', endpoint, model: 'gemini-3.8-flash', apiKey: key });
    assert.equal(r.diagnosticStatus, 'INVALID_RESPONSE');

    // Timeout
    mode = 'hang';
    r = await AI.testProviderConnection({ providerId: 'gemini', endpoint, model: 'gemini-3.8-flash', apiKey: key, timeoutMs: 80 });
    assert.equal(r.diagnosticStatus, 'TIMEOUT');
    assert.ok(r.latencyMs >= 60);

    // External AbortController cancellation
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 30);
    r = await AI.testProviderConnection({ providerId: 'gemini', endpoint, model: 'gemini-3.8-flash', apiKey: key, timeoutMs: 5000, signal: ac.signal });
    assert.equal(r.ok, false);
    assert.equal(r.diagnosticStatus, 'ABORTED');
  } finally {
    server.close();
  }
});
