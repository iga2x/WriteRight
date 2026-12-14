'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Dict = require('../personal-dictionary.js');
const AI = require('../ai-provider.js');

test('Phase 24.2: Level 1 Built-in offline lookup handles bro, BTW, API, OPNsense, gonna, and ambiguous bank', () => {
  // bro -> informal slang
  const bro = Dict.lookupBuiltinWord('bro');
  assert.equal(bro.found, true);
  assert.equal(bro.sourceType, 'builtin');
  assert.equal(bro.senses[0].category, 'informal');
  assert.equal(bro.senses[0].formality, 'informal');
  assert.ok(bro.senses[0].relatedWords.includes('brother'));
  assert.ok(bro.senses[0].examples.length >= 2);

  // BTW -> abbreviation
  const btw = Dict.lookupBuiltinWord('BTW');
  assert.equal(btw.found, true);
  assert.equal(btw.senses[0].category, 'abbreviation');

  // API -> technical acronym
  const api = Dict.lookupBuiltinWord('API');
  assert.equal(api.found, true);
  assert.equal(api.senses[0].category, 'acronym');
  assert.equal(api.senses[0].formality, 'technical');

  // OPNsense -> brand / technical product
  const opn = Dict.lookupBuiltinWord('OPNsense');
  assert.equal(opn.found, true);
  assert.equal(opn.senses[0].category, 'brand');
  assert.equal(opn.senses[0].formality, 'technical');

  // gonna -> informal expression
  const gonna = Dict.lookupBuiltinWord('gonna');
  assert.equal(gonna.found, true);
  assert.equal(gonna.senses[0].category, 'informal');
  assert.equal(gonna.senses[0].formality, 'informal');

  // bank -> ambiguous with 2 distinct senses (financial institution vs river bank)
  const bank = Dict.lookupBuiltinWord('bank');
  assert.equal(bank.found, true);
  assert.equal(bank.ambiguous, true);
  assert.equal(bank.senses.length, 2);
  assert.match(bank.senses[0].label, /Financial/i);
  assert.match(bank.senses[1].label, /river/i);

  // Context hint "river" ranks river sense first
  const bankRiver = Dict.lookupBuiltinWord('bank', 'river');
  assert.match(bankRiver.senses[0].label, /river/i);

  // Unknown word is NOT blindly classified as slang
  const unknown = Dict.lookupBuiltinWord('xylophonistxyz');
  assert.equal(unknown.found, false);
  assert.deepEqual(unknown.senses, []);
});

test('Phase 24.2: Level 2 Online dictionary response parsing supports multiple senses and handles empty/invalid responses', () => {
  const sampleApiPayload = [
    {
      word: 'bank',
      meanings: [
        {
          partOfSpeech: 'noun',
          definitions: [
            { definition: 'An institution where one can place and borrow money.', example: 'She went to the bank.' },
            { definition: 'An edge of a river or stream.', example: 'They walked along the bank.' },
          ],
          synonyms: ['riverbank'],
        },
      ],
    },
  ];
  const parsed = Dict.parseOnlineDictionaryResponse('bank', sampleApiPayload);
  assert.equal(parsed.found, true);
  assert.equal(parsed.sourceType, 'online');
  assert.equal(parsed.ambiguous, true);
  assert.equal(parsed.senses.length, 2);
  assert.equal(parsed.senses[0].sourceReference, 'Online dictionary (dictionaryapi.dev)');

  assert.equal(Dict.parseOnlineDictionaryResponse('nope', []).found, false);
  assert.equal(Dict.parseOnlineDictionaryResponse('nope', null).found, false);
});

test('Phase 24.2: Level 3 AI enrichment reuses existing AI provider, validates JSON, distinguishes AI source, and preserves existing entry', async () => {
  const capturedBodies = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      capturedBodies.push(JSON.parse(body));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{
          finish_reason: 'stop',
          message: {
            role: 'assistant',
            content: JSON.stringify({
              definition: 'Informal shortening of brother; friendly form of address.',
              partOfSpeech: 'Noun / form of address',
              language: 'English',
              category: 'informal',
              formality: 'informal',
              relatedWords: ['brother', 'sibling'],
              usageContexts: ['Casual conversation', 'messaging'],
              synonyms: ['buddy', 'mate'],
              examples: ['Thanks, bro!'],
              notes: 'Common in casual speech.',
            }),
          },
        }],
      }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    // Reject non-user-triggered call
    await assert.rejects(
      () => AI.enrichDictionaryWord({ word: 'bro', config: { aiProvider: 'lmstudio' }, userTriggered: false }),
      /explicitly triggered/i
    );

    // Reject missing cloud API key
    await assert.rejects(
      () => AI.enrichDictionaryWord({ word: 'bro', config: { aiProvider: 'groq', aiApiKey: '' }, userTriggered: true }),
      /API key/i
    );

    // Valid user-triggered local AI enrichment
    const rawOut = await AI.enrichDictionaryWord({
      word: 'bro',
      contextHint: 'casual greeting',
      userTriggered: true,
      config: {
        aiProvider: 'lmstudio',
        aiEndpoint: `http://127.0.0.1:${port}/v1/chat/completions`,
        aiModel: 'local-model',
      },
    });
    assert.equal(capturedBodies.length, 1);
    assert.match(capturedBodies[0].messages[1].content, /bro/);
    assert.match(capturedBodies[0].messages[1].content, /casual greeting/);

    const parsed = Dict.parseAiEnrichmentResponse('bro', rawOut.rawText, rawOut);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.sourceType, 'ai');
    assert.match(parsed.entry.sourceReference, /AI-generated suggestion/i);
    assert.equal(parsed.entry.formality, 'informal');

    // Update existing entry in-place without creating duplicates
    let entries = Dict.addOrUpdateEntry([], { word: 'bro' }, { allowUpdate: false }).entries;
    const origCreated = entries[0].createdAt;
    const upd = Dict.updateExistingEntry(entries, 'bro', parsed.entry);
    assert.equal(upd.ok, true);
    assert.equal(upd.entries.length, 1);
    assert.equal(upd.entries[0].createdAt, origCreated);

    // Invalid AI JSON rejected cleanly
    assert.equal(Dict.parseAiEnrichmentResponse('bro', 'not json at all').ok, false);
  } finally {
    server.close();
  }
});
