'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const AI = require('../ai-provider.js');

test('All 10 AI writing actions are registered with valid prompts and replaceability', () => {
  const expected = [
    'rewrite', 'clarity', 'tone_professional', 'tone_casual', 'tone_formal',
    'shorten', 'expand', 'explain', 'alternatives', 'structure',
  ];
  for (const id of expected) {
    assert.ok(AI.AI_ACTIONS[id], `Missing AI action: ${id}`);
    const prompt = AI.buildPrompt(id, 'Sample text.');
    assert.ok(prompt.system.length > 10);
    assert.ok(prompt.user.includes('Sample text.'));
  }
  assert.equal(AI.AI_ACTIONS.explain.replaceable, false);
  assert.equal(AI.AI_ACTIONS.alternatives.replaceable, false);
  assert.equal(AI.AI_ACTIONS.rewrite.replaceable, true);
});

test('Safety guards block automatic calls, disabled AI, oversized documents, and missing cloud API keys', async () => {
  const cfg = { aiEnabled: true, aiProvider: 'ollama', aiEndpoint: 'http://localhost:11434/api/chat', aiModel: 'llama3.2' };

  // Must require explicit user trigger
  await assert.rejects(
    () => AI.runAiAction({ actionId: 'rewrite', text: 'Hello world.', config: cfg, userTriggered: false }),
    /explicitly triggered/i
  );

  // Must respect opt-in disabled state
  await assert.rejects(
    () => AI.runAiAction({ actionId: 'rewrite', text: 'Hello world.', config: { ...cfg, aiEnabled: false }, userTriggered: true }),
    /disabled/i
  );

  // Must refuse full long documents (> MAX_AI_INPUT_CHARS)
  const hugeDoc = 'Sentence. '.repeat(400);
  await assert.rejects(
    () => AI.runAiAction({ actionId: 'rewrite', text: hugeDoc, config: cfg, userTriggered: true }),
    /never sends entire long documents/i
  );

  // Cloud provider without API key must fail cleanly
  await assert.rejects(
    () => AI.runAiAction({
      actionId: 'rewrite',
      text: 'Hello world.',
      config: { aiEnabled: true, aiProvider: 'anthropic', aiEndpoint: 'https://api.anthropic.com/v1/messages', aiModel: 'claude-3-5-haiku-latest', aiApiKey: '' },
      userTriggered: true,
    }),
    /API key is required/i
  );
});

test('Local Ollama provider works end-to-end over HTTP and requires user approval', async () => {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const parsed = JSON.parse(body);
      assert.equal(parsed.stream, false);
      assert.equal(parsed.model, 'llama3.2');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: { role: 'assistant', content: 'Improved professional sentence.' } }));
    });
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    const out = await AI.runAiAction({
      actionId: 'tone_professional',
      text: 'hey can u send that thing asap',
      config: {
        aiEnabled: true,
        aiProvider: 'ollama',
        aiEndpoint: `http://127.0.0.1:${port}/api/chat`,
        aiModel: 'llama3.2',
      },
      userTriggered: true,
    });
    assert.equal(out.resultText, 'Improved professional sentence.');
    assert.equal(out.provider, 'ollama');
    assert.equal(out.isLocal, true);
    assert.equal(out.requiresApproval, true);
    assert.equal(out.replaceable, true);
  } finally {
    server.close();
  }
});

test('Local OpenAI-compatible provider works end-to-end without requiring an API key', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: 'Concise version.' } }],
    }));
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    const out = await AI.runAiAction({
      actionId: 'shorten',
      text: 'This is a somewhat unnecessarily long sentence that can be made shorter.',
      config: {
        aiEnabled: true,
        aiProvider: 'openai-compatible',
        aiEndpoint: `http://127.0.0.1:${port}/v1/chat/completions`,
        aiModel: 'local-model',
      },
      userTriggered: true,
    });
    assert.equal(out.resultText, 'Concise version.');
    assert.equal(out.provider, 'openai-compatible');
    assert.equal(out.requiresApproval, true);
  } finally {
    server.close();
  }
});

test('Provider abstraction supports registering additional custom providers', async () => {
  AI.registerProvider('custom-test-provider', {
    async request({ user }) {
      return { text: 'CUSTOM:' + user.slice(0, 20), provider: 'custom-test-provider', model: 'v1' };
    },
  });
  assert.ok(AI.listProviders().includes('custom-test-provider'));

  const out = await AI.runAiAction({
    actionId: 'clarity',
    text: 'Test custom provider.',
    config: { aiEnabled: true, aiProvider: 'custom-test-provider', aiEndpoint: 'http://localhost:9999', aiModel: 'v1' },
    userTriggered: true,
  });
  assert.ok(out.resultText.startsWith('CUSTOM:'));
  assert.equal(out.provider, 'custom-test-provider');
});

test('Unavailable local LLM endpoint returns a clear error message', async () => {
  const temp = http.createServer();
  await new Promise((r) => temp.listen(0, '127.0.0.1', r));
  const { port } = temp.address();
  await new Promise((r) => temp.close(r));

  await assert.rejects(
    () => AI.runAiAction({
      actionId: 'rewrite',
      text: 'Test unreachable local LLM.',
      config: { aiEnabled: true, aiProvider: 'ollama', aiEndpoint: `http://127.0.0.1:${port}/api/chat`, aiModel: 'llama3.2' },
      userTriggered: true,
    }),
    /Could not reach local AI endpoint/
  );
});
