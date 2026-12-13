'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Spell = require('../spell-engine.js');
const Engine = require('../grammar-engine.js');

test('Phase 19 Spelling: detects all 5 misspellings in "I ma a byo, woh loev to raed book" with exact offsets', () => {
  const input = 'I ma a byo, woh loev to raed book';
  const matches = Spell.checkSpelling(input);

  const byWord = Object.fromEntries(matches.map((m) => [m.errorText, m]));
  assert.deepEqual(Object.keys(byWord), ['ma', 'byo', 'woh', 'loev', 'raed']);

  assert.equal(byWord.ma.replacements[0], 'am');
  assert.equal(byWord.byo.replacements[0], 'boy');
  assert.equal(byWord.woh.replacements[0], 'who');
  assert.equal(byWord.loev.replacements[0], 'love');
  assert.equal(byWord.raed.replacements[0], 'read');

  // Verify exact character offsets and punctuation preservation (comma after "byo" is untouched)
  for (const m of matches) {
    assert.equal(input.slice(m.offset, m.offset + m.length), m.errorText);
    assert.equal(m.isSpelling, true);
    assert.equal(m.category, 'correctness');
    assert.ok(m.message.includes('Possible spelling mistake'));
    assert.ok(['high', 'medium', 'low'].includes(m.confidence));
  }
  assert.equal(input[byWord.byo.offset + byWord.byo.length], ',');
});

test('Phase 19 Spelling: supports capitalization, contractions, possessives, punctuation, and personal dictionary', () => {
  // Capitalization preservation
  const cap = Spell.checkSpelling('Raed this mesage. RAED it.');
  const first = cap.find((m) => m.errorText === 'Raed');
  const second = cap.find((m) => m.errorText === 'mesage');
  assert.ok(first && first.replacements[0] === 'Read');
  assert.ok(second && second.replacements[0] === 'message');

  // Contractions & possessives produce zero false positives
  const validText = "I'm sure they're happy with the boy's long-term plan, and she doesn't mind.";
  assert.deepEqual(Spell.checkSpelling(validText), []);

  // Personal dictionary suppresses flagged custom terms
  const customSentence = 'We deployed zylophobe to production.';
  const beforeDict = Spell.checkSpelling(customSentence);
  // Even if unknown word has or lacks candidates, personal dictionary must mark it known
  assert.equal(Spell.isKnownWord('zylophobe'), false);
  assert.equal(Spell.isKnownWord('zylophobe', new Set(['zylophobe'])), true);
  assert.equal(Spell.checkSpelling('I loev WriteRight.', { personalDictionary: ['loev'] }).length, 0);
  void beforeDict;
});

test('Phase 19 Spelling: avoids false positives on proper nouns, acronyms, URLs, emails, and code identifiers', () => {
  const text =
    'Alice and Bob visited Tokyo using Chrome and GitHub Copilot. ' +
    'Check https://example.com/docs or email dev@example.org about HTML, API, and camelCaseVar.';
  const matches = Spell.checkSpelling(text);
  assert.deepEqual(matches, []);
});

test('Phase 19 Spelling: Accept All skips ambiguous or low-confidence matches', () => {
  const state = {
    text: 'I loev xqz.',
    matches: [
      {
        id: 1,
        offset: 2,
        length: 4,
        errorText: 'loev',
        replacements: ['love'],
        confidence: 'high',
        ambiguous: false,
        isSpelling: true,
        ruleId: 'WR_OFFLINE_SPELLING',
      },
      {
        id: 2,
        offset: 7,
        length: 3,
        errorText: 'xqz',
        replacements: ['axe', 'box'],
        confidence: 'medium',
        ambiguous: true,
        isSpelling: true,
        ruleId: 'WR_OFFLINE_SPELLING',
      },
    ],
    undoStack: [],
  };
  const res = Engine.applyAllCorrectionsToState(state);
  assert.equal(res.ok, true);
  assert.equal(res.count, 1);
  assert.equal(state.text, 'I love xqz.');
  assert.equal(state.matches.length, 1);
  assert.equal(state.matches[0].errorText, 'xqz');
});

test('Phase 19 Spelling: performance stays fast on 20,000-character document without reloading index', () => {
  Spell.getStats(); // warm singleton once
  const chunk = 'This is a clean sentence with one mesage typo. ';
  const bigDoc = chunk.repeat(Math.floor(20000 / chunk.length));
  const t0 = Date.now();
  const matches = Spell.checkSpelling(bigDoc);
  const elapsed = Date.now() - t0;

  assert.ok(matches.length > 400, `Expected >400 matches, got ${matches.length}`);
  assert.ok(elapsed < 500, `Expected <500ms for 20k chars, took ${elapsed}ms`);
});
