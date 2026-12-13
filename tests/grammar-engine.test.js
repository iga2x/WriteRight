'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../grammar-engine.js');

function assertValidNonOverlapping(text, matches) {
  let prevEnd = 0;
  for (const m of matches) {
    assert.ok(Number.isInteger(m.offset) && m.offset >= 0, `Invalid offset: ${m.offset}`);
    assert.ok(Number.isInteger(m.length) && m.length > 0, `Invalid length: ${m.length}`);
    assert.ok(m.offset + m.length <= text.length, `Range exceeds text length`);
    assert.equal(text.slice(m.offset, m.offset + m.length), m.errorText, 'errorText must match exact original slice');
    assert.ok(m.offset >= prevEnd, `Overlapping matches detected at offset ${m.offset} < ${prevEnd}`);
    prevEnd = m.offset + m.length;
    for (const rep of m.replacements) {
      assert.equal(typeof rep, 'string');
      assert.notEqual(rep, 'null');
      assert.notEqual(rep, 'undefined');
      assert.notEqual(rep, m.errorText, 'No-op replacement should be filtered out');
    }
    assert.notEqual(m.title, 'null');
    assert.notEqual(m.message, 'null');
  }
}

// ---------------------------------------------------------------------------
// Required 8 Test Cases
// ---------------------------------------------------------------------------
test('Case 1: "Their going to the store yesterday." -> "They went to the store yesterday."', () => {
  const input = 'Their going to the store yesterday.';
  // Simulate LanguageTool returning only a partial homophone fix ("Their" -> "They're")
  const mockLt = [
    {
      offset: 0,
      length: 5,
      message: 'Did you mean "They\'re"?',
      shortMessage: 'Confused words',
      replacements: [{ value: "They're" }],
      rule: { id: 'THEIR_IS', issueType: 'misspelling', category: { id: 'CONFUSED_WORDS', name: 'Confused Words' } },
    },
  ];
  const matches = Engine.processMatches(input, mockLt);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].scope, 'phrase');
  assert.equal(matches[0].errorText, 'Their going');
  assert.equal(matches[0].replacements[0], 'They went');
  assert.equal(Engine.applyMatchesToText(input, matches), 'They went to the store yesterday.');
});

test('Case 2: "She don\'t know what happened." -> "She doesn\'t know what happened."', () => {
  const input = "She don't know what happened.";
  // Simulate LanguageTool also flagging "don't" -> "doesn't" (must not duplicate!)
  const mockLt = [
    {
      offset: 4,
      length: 5,
      message: 'Did you mean "doesn\'t"?',
      shortMessage: 'Grammar',
      replacements: [{ value: "doesn't" }],
      rule: { id: 'HE_VERB_AGR', issueType: 'grammar', category: { id: 'GRAMMAR', name: 'Grammar' } },
    },
  ];
  const matches = Engine.processMatches(input, mockLt);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
  assert.equal(Engine.applyMatchesToText(input, matches), "She doesn't know what happened.");
});

test('Case 3: "I has been working here for three years." -> "I have been working here for three years."', () => {
  const input = 'I has been working here for three years.';
  const matches = Engine.processMatches(input, []);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].errorText, 'I has');
  assert.equal(matches[0].replacements[0], 'I have');
  assert.equal(Engine.applyMatchesToText(input, matches), 'I have been working here for three years.');
});

test('Case 4: "The informations are incorrect." -> "The information is incorrect."', () => {
  const input = 'The informations are incorrect.';
  // Simulate LanguageTool only flagging "informations" -> "information"
  const mockLt = [
    {
      offset: 4,
      length: 12,
      message: 'Uncountable noun',
      shortMessage: 'Grammar',
      replacements: [{ value: 'information' }],
      rule: { id: 'INFORMATIONS', issueType: 'grammar', category: { id: 'GRAMMAR', name: 'Grammar' } },
    },
  ];
  const matches = Engine.processMatches(input, mockLt);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].scope, 'phrase');
  assert.equal(matches[0].errorText, 'informations are');
  assert.equal(matches[0].replacements[0], 'information is');
  assert.equal(Engine.applyMatchesToText(input, matches), 'The information is incorrect.');
});

test('Case 5: "Me and him was planning to visit Japan." -> "He and I were planning to visit Japan."', () => {
  const input = 'Me and him was planning to visit Japan.';
  // Simulate LanguageTool returning fragmented word-level matches
  const mockLt = [
    {
      offset: 0,
      length: 2,
      message: 'Use "I"',
      shortMessage: 'Grammar',
      replacements: [{ value: 'I' }],
      rule: { id: 'ME_SUBJECT', issueType: 'grammar', category: { id: 'GRAMMAR', name: 'Grammar' } },
    },
    {
      offset: 11,
      length: 3,
      message: 'Use "were"',
      shortMessage: 'Grammar',
      replacements: [{ value: 'were' }],
      rule: { id: 'WAS_WERE', issueType: 'grammar', category: { id: 'GRAMMAR', name: 'Grammar' } },
    },
  ];
  const matches = Engine.processMatches(input, mockLt);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].scope, 'phrase');
  assert.equal(matches[0].errorText, 'Me and him was');
  assert.equal(matches[0].replacements[0], 'He and I were');
  assert.equal(Engine.applyMatchesToText(input, matches), 'He and I were planning to visit Japan.');
});

test('Case 6: "We doesn\'t have enough time." -> "We don\'t have enough time."', () => {
  const input = "We doesn't have enough time.";
  const matches = Engine.processMatches(input, []);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].errorText, "We doesn't");
  assert.equal(matches[0].replacements[0], "We don't");
  assert.equal(Engine.applyMatchesToText(input, matches), "We don't have enough time.");
});

test('Case 7: "I went to school yesterday." -> No grammar error', () => {
  const input = 'I went to school yesterday.';
  const matches = Engine.processMatches(input, []);
  assert.deepEqual(matches, []);
});

test('Case 8: "This is a perfectly written sentence." -> No grammar error', () => {
  const input = 'This is a perfectly written sentence.';
  const matches = Engine.processMatches(input, []);
  assert.deepEqual(matches, []);
});

// ---------------------------------------------------------------------------
// Additional Technical & Regression Tests
// ---------------------------------------------------------------------------
test('Combined clause: "Their going to the store yesterday, and she don\'t know what happened."', () => {
  const input = "Their going to the store yesterday, and she don't know what happened.";
  const matches = Engine.processMatches(input, []);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 2);
  assert.equal(
    Engine.applyMatchesToText(input, matches),
    "They went to the store yesterday, and she doesn't know what happened."
  );
});

test('Non-past tense context: "Their going to the store tomorrow." -> "They\'re going to the store tomorrow."', () => {
  const input = 'Their going to the store tomorrow.';
  const matches = Engine.processMatches(input, []);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
  assert.equal(Engine.applyMatchesToText(input, matches), "They're going to the store tomorrow.");
});

test('False whitespace suggestions are filtered out while genuine inline double spaces remain', () => {
  const textWithIndent = 'Hi Sarah,\n        \nHello  world.';
  const mockLt = [
    // Indentation whitespace touching newline -> FALSE POSITIVE (must be filtered)
    {
      offset: 10,
      length: 8,
      message: 'Possible typo: you repeated a whitespace',
      shortMessage: 'Whitespace',
      replacements: [{ value: ' ' }],
      rule: { id: 'WHITESPACE_RULE', issueType: 'whitespace', category: { id: 'TYPOGRAPHY', name: 'Typography' } },
    },
    // Genuine inline double space -> KEPT
    {
      offset: 24,
      length: 2,
      message: 'Possible typo: you repeated a whitespace',
      shortMessage: 'Whitespace',
      replacements: [{ value: ' ' }],
      rule: { id: 'WHITESPACE_RULE', issueType: 'whitespace', category: { id: 'TYPOGRAPHY', name: 'Typography' } },
    },
  ];
  const matches = Engine.processMatches(textWithIndent, mockLt);
  assertValidNonOverlapping(textWithIndent, matches);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].offset, 24);
  assert.equal(matches[0].errorText, '  ');
});

test('Duplicate LanguageTool matches are deduplicated', () => {
  const input = 'This is a testt sentence.';
  const dup = {
    offset: 10,
    length: 5,
    message: 'Possible spelling mistake found.',
    shortMessage: 'Spelling mistake',
    replacements: [{ value: 'test' }],
    rule: { id: 'MORFOLOGIK_RULE_EN_US', issueType: 'misspelling', category: { id: 'TYPOS', name: 'Possible Typo' } },
  };
  const matches = Engine.processMatches(input, [dup, { ...dup }]);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
});

test('Punctuation detection catches space before punctuation and repeated punctuation without touching ellipsis', () => {
  const input = 'Hello , world.. Wait...';
  const matches = Engine.processMatches(input, []);
  assertValidNonOverlapping(input, matches);
  assert.equal(Engine.applyMatchesToText(input, matches), 'Hello, world. Wait...');
});

test('Empty text, invalid offsets, and null API payloads are handled safely without "null" strings', () => {
  assert.deepEqual(Engine.processMatches('', []), []);
  assert.deepEqual(Engine.processMatches('   ', []), []);
  assert.deepEqual(Engine.processMatches('hi', []), []);
  assert.deepEqual(Engine.processMatches(null, null), []);

  const input = 'This is a valid sentence.';
  const malformedLt = [
    null,
    {},
    { offset: -1, length: 4, replacements: [{ value: 'x' }] },
    { offset: 999, length: 4, replacements: [{ value: 'x' }] },
    {
      offset: 0,
      length: 4,
      shortMessage: null,
      message: 'null',
      replacements: [{ value: null }, { value: 'null' }, { value: 'This' }], // all invalid or no-op
      rule: { id: 'TEST_RULE', issueType: 'grammar', category: { id: 'GRAMMAR', name: null } },
    },
  ];
  const matches = Engine.processMatches(input, malformedLt);
  assertValidNonOverlapping(input, matches);
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].replacements, []);
  assert.equal(matches[0].title, 'Suggestion');
  assert.equal(matches[0].message, 'Suggestion');
});

test('Categorization accurately distinguishes correctness, clarity, engagement, and delivery', () => {
  assert.equal(
    Engine.categorizeMatch({ rule: { id: 'WHITESPACE_RULE', issueType: 'whitespace', category: { id: 'TYPOGRAPHY' } } }),
    'correctness'
  );
  assert.equal(
    Engine.categorizeMatch({ rule: { id: 'REDUNDANCY_RULE', issueType: 'grammar', category: { id: 'REDUNDANCY' } } }),
    'clarity'
  );
  assert.equal(
    Engine.categorizeMatch({ rule: { id: 'STYLE_RULE', issueType: 'style', category: { id: 'STYLE' } } }),
    'engagement'
  );
  assert.equal(
    Engine.categorizeMatch({ rule: { id: 'IRREGARDLESS', issueType: 'grammar', category: { id: 'COLLOQUIALISMS' } } }),
    'delivery'
  );
});
