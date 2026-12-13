'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../grammar-engine.js');

function checkOffline(text) {
  return Engine.processMatches(text, [], { enableLocalRules: true, enableOfflineSpelling: true });
}

test('Phase 19 Grammar Quality: all 10 required offline test sentences produce expected corrections', () => {
  const cases = [
    {
      input: 'Their going to the store yesterday.',
      expected: 'They went to the store yesterday.',
    },
    {
      input: 'I has a meeting.',
      expected: 'I have a meeting.',
    },
    {
      input: "She don't like it.",
      expected: "She doesn't like it.",
    },
    {
      input: 'Me and him was planning to meet.',
      expected: 'He and I were planning to meet.',
    },
    {
      input: 'I recieved teh mesage.',
      expected: 'I received the message.',
    },
    {
      input: 'He go to school every day.',
      expected: 'He goes to school every day.',
    },
    {
      input: 'I have an apple and a orange.',
      expected: 'I have an apple and an orange.',
    },
    {
      input: 'The informations are incorrect.',
      expected: 'The information is incorrect.',
    },
    {
      input: 'This are my books.',
      expected: 'These are my books.',
    },
  ];

  for (const tc of cases) {
    const matches = checkOffline(tc.input);
    assert.ok(matches.length >= 1, `Expected matches for "${tc.input}"`);
    const fixed = Engine.applyMatchesToText(tc.input, matches);
    assert.equal(fixed, tc.expected, `Mismatch for "${tc.input}"`);
  }

  // Case 10: GitHub Copilot real-world sentence
  const copilotInput = 'I ma a byo, woh loev to raed book';
  const copilotMatches = checkOffline(copilotInput);
  assert.ok(copilotMatches.length >= 5, `Expected at least 5 spelling matches, got ${copilotMatches.length}`);
  const applied = Engine.applyMatchesToText(copilotInput, copilotMatches);
  assert.equal(applied, 'I am a boy, who love to read book');
});

test('Phase 19 Grammar Quality: additional contextual rules (could of, comparative than, your welcome, bare noun)', () => {
  assert.equal(
    Engine.applyMatchesToText('You should of told me earlier.', checkOffline('You should of told me earlier.')),
    'You should have told me earlier.'
  );
  assert.equal(
    Engine.applyMatchesToText('This plan is better then the old one.', checkOffline('This plan is better then the old one.')),
    'This plan is better than the old one.'
  );
  assert.equal(
    Engine.applyMatchesToText('Your welcome to join us.', checkOffline('Your welcome to join us.')),
    "You're welcome to join us."
  );
  assert.equal(
    Engine.applyMatchesToText('These is my favorite book.', checkOffline('These is my favorite book.')),
    'This is my favorite book.'
  );
  assert.equal(
    Engine.applyMatchesToText('I bought an book yesterday.', checkOffline('I bought an book yesterday.')),
    'I bought a book yesterday.'
  );
  const bareMatches = checkOffline('I like to read book.');
  assert.ok(bareMatches.some((m) => m.ruleId === 'WR_BARE_SINGULAR_NOUN'));
});

test('Phase 19 Grammar Quality: clean English sentences produce zero false positives', () => {
  const cleanSentences = [
    'I went to school yesterday.',
    'This is a perfectly written sentence.',
    'Does he go to school every day?',
    'Let it go and move forward.',
    'She attended a university in Europe.',
    'Please wait an hour before calling back.',
    'They have an apple and an orange on the table.',
    'These are my books, and that is your notebook.',
    'We received the message this morning.',
  ];

  for (const s of cleanSentences) {
    const matches = checkOffline(s);
    assert.deepEqual(matches, [], `Unexpected false positive in "${s}": ${JSON.stringify(matches)}`);
  }
});

test('Phase 19 Grammar Quality: spelling and grammar rules never overlap or duplicate on the same span', () => {
  const text = 'The informations are incorrect, and I recieved teh mesage at 5pm.';
  const matches = checkOffline(text);
  for (let i = 1; i < matches.length; i++) {
    const prev = matches[i - 1];
    const curr = matches[i];
    assert.ok(prev.offset + prev.length <= curr.offset, 'Matches must not overlap');
  }
  // Uncountable phrase rule should beat single-word offline spelling on "informations"
  assert.ok(matches.some((m) => m.ruleId === 'WR_UNCOUNTABLE_AGREEMENT' && m.errorText === 'informations are'));
  assert.ok(!matches.some((m) => m.ruleId === 'WR_OFFLINE_SPELLING' && m.errorText === 'informations'));
});
