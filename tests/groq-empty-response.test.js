'use strict';

// Phase 13 — Groq Empty Response & OpenAI-Compatible Parsing Regression Tests (Mocked HTTP)
// Distinguishes mocked HTTP verification from real live Groq API connections.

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

test('[MOCK] Groq Test Connection and AI Rewrite share endpoint, stream:false, auth, and parser', async () => {
  const requests = [];
  const { server, port } = await startMockServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const parsed = JSON.parse(body);
      requests.push({ method: req.method, url: req.url, headers: req.headers, body: parsed });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: parsed.max_tokens === 64 ? 'OK' : 'Polished rewrite.' } }],
      }));
    });
  });

  try {
    const endpoint = `http://127.0.0.1:${port}/openai/v1/chat/completions`;
    const model = 'llama-3.3-70b-versatile';
    const key = 'mock-groq-secret-123';

    // 1. Test Connection
    const conn = await AI.testProviderConnection({ providerId: 'groq', endpoint, model, apiKey: key });
    assert.equal(conn.ok, true);
    assert.equal(conn.status, 'LIVE TEST PASSED');
    assert.equal(conn.httpStatus, 200);
    assert.equal(conn.model, model);

    // 2. Actual AI Rewrite
    const rw = await AI.runAiAction({
      actionId: 'rewrite',
      text: 'This sentence needs polish.',
      config: { aiEnabled: true, aiProvider: 'groq', aiEndpoint: endpoint, aiModel: model, aiApiKey: key },
      userTriggered: true,
    });
    assert.equal(rw.resultText, 'Polished rewrite.');
    assert.equal(rw.provider, 'groq');
    assert.equal(rw.model, model);

    // Verify both requests honored the Groq API contract
    assert.equal(requests.length, 2);
    for (const r of requests) {
      assert.equal(r.method, 'POST');
      assert.equal(r.url, '/openai/v1/chat/completions');
      assert.equal(r.headers.authorization, `Bearer ${key}`);
      assert.equal(r.headers['content-type'], 'application/json');
      assert.equal(r.body.model, model);
      assert.equal(r.body.stream, false);
      assert.ok(Array.isArray(r.body.messages) && r.body.messages.length === 2);
    }
    assert.equal(requests[0].body.max_tokens, 64);
  } finally {
    server.close();
  }
});

test('[MOCK] Groq parser distinguishes empty content, missing choices, missing message, missing content, refusal, reasoning-only, error JSON, empty body, and invalid JSON', async () => {
  let payload = null;
  let status = 200;
  let raw = null;
  const { server, port } = await startMockServer((_req, res) => {
    res.writeHead(status, { 'Content-Type': raw !== null ? 'text/plain' : 'application/json' });
    res.end(raw !== null ? raw : JSON.stringify(payload));
  });

  try {
    const endpoint = `http://127.0.0.1:${port}/openai/v1/chat/completions`;
    const key = 'mock-groq-key-never-leak';
    const run = () => AI.testProviderConnection({ providerId: 'groq', endpoint, model: 'llama-3.3-70b-versatile', apiKey: key });

    // 1. Empty message content ("")
    status = 200; raw = null;
    payload = { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '   ' } }] };
    let r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'empty_content');
    assert.equal(r.missingContent, true);
    assert.equal(r.bodyEmpty, false);
    assert.ok(r.error.includes('GroqCloud') && r.error.includes('llama-3.3-70b-versatile') && r.error.includes('HTTP 200'));
    assert.ok(!r.error.includes(key));

    // 2. Missing choices
    payload = { id: 'chatcmpl-1' };
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'missing_choices');

    // 3. Missing message
    payload = { choices: [{ finish_reason: 'stop' }] };
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'missing_message');

    // 4. Missing content (null)
    payload = { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: null } }] };
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'missing_content');

    // 5. Refusal response
    payload = { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: null, refusal: 'Cannot assist.' } }] };
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'refusal');

    // 6. Reasoning-only response (e.g. reasoning model hitting length limit)
    payload = { choices: [{ finish_reason: 'length', message: { role: 'assistant', content: '', reasoning: 'Let me think...' } }] };
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'reasoning_only');
    assert.match(r.error, /Reasoning-only/i);

    // 7. Error JSON inside HTTP 200
    payload = { error: { message: 'Gateway overloaded' } };
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'provider_error');

    // 8. Empty HTTP 200 body
    raw = '';
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'empty_body');
    assert.equal(r.bodyEmpty, true);

    // 9. Invalid / non-JSON response
    raw = '<html>502 Bad Gateway</html>';
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, 'invalid_json');
    assert.equal(r.bodyEmpty, false);

    // 10. HTTP 429 error response
    status = 429; raw = null;
    payload = { error: { message: 'Rate limit reached' } };
    r = await run();
    assert.equal(r.ok, false);
    assert.equal(r.status, 'RATE LIMITED');
    assert.equal(r.httpStatus, 429);
  } finally {
    server.close();
  }
});
