'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../grammar-engine.js');

test('Clean text with 0 issues receives score 100', () => {
  const text = 'This is a perfectly written sentence.';
  const res = Engine.calculateWritingScore(text, [], { status: 'done' });
  assert.equal(res.state, 'scored');
  assert.equal(res.score, 100);
  assert.equal(res.display, '100');
  assert.equal(res.totalSuggestions, 0);
  assert.deepEqual(res.counts, { correctness: 0, clarity: 0, engagement: 0, delivery: 0 });
});

test('Requirement 1: Perfect score (100) is never awarded when unresolved significant errors exist', () => {
  // Even in a 2,000-word document with 1 grammar error
  const longText = ('This is a clean sentence. ').repeat(400).trim();
  const singleGrammarError = [
    { offset: 0, length: 4, category: 'correctness', issueType: 'grammar', ruleId: 'TEST_GRAMMAR', scope: 'word' },
  ];
  const res = Engine.calculateWritingScore(longText, singleGrammarError, { status: 'done' });
  assert.equal(res.state, 'scored');
  assert.ok(res.score < 100, `Expected < 100 with unresolved grammar error, got ${res.score}`);
  assert.ok(res.score >= 95, `Expected high score for 1 error in 2000 words, got ${res.score}`);

  // Also with 1 clarity error in a long document
  const singleClarityError = [
    { offset: 0, length: 4, category: 'clarity', issueType: 'style', ruleId: 'REDUNDANCY', scope: 'phrase' },
  ];
  const resClarity = Engine.calculateWritingScore(longText, singleClarityError, { status: 'done' });
  assert.ok(resClarity.score < 100, `Expected < 100 with unresolved clarity error, got ${resClarity.score}`);
});

test('Requirement 2: 7 correctness suggestions in 38 words does NOT collapse to 0', () => {
  const text38 =
    'Their going to the libary tomorow to returned the books. I has alot of work to do, ' +
    'but i will try to finish it before the the deadline. Me and him was planning on meeting ' +
    'at 5pm, irregardless of the whether.';
  const matches = Array.from({ length: 7 }, (_, i) => ({
    offset: i * 10,
    length: 4,
    category: 'correctness',
    issueType: i < 2 ? 'misspelling' : 'grammar',
    isSpelling: i < 2,
    ruleId: `RULE_${i}`,
    scope: 'word',
  }));
  const res = Engine.calculateWritingScore(text38, matches, { status: 'done' });
  assert.equal(res.state, 'scored');
  assert.ok(res.score > 30 && res.score < 85, `Expected realistic mid-range score, got ${res.score}`);
  assert.equal(res.counts.correctness, 7);
  assert.equal(res.totalSuggestions, 7);
});

test('Requirement 2: Single typo in a 5-word sentence does NOT collapse to 0', () => {
  const text = 'Hello worl how are you?';
  const matches = [
    { offset: 6, length: 4, category: 'correctness', issueType: 'misspelling', isSpelling: true, ruleId: 'TYPO' },
  ];
  const res = Engine.calculateWritingScore(text, matches, { status: 'done' });
  assert.ok(res.score >= 75 && res.score <= 92, `Expected 75..92 for 1 typo in 5 words, got ${res.score}`);
});

test('Requirement 3: Long documents are not excessively penalized compared to short documents', () => {
  const shortText = ('The quick brown fox jumps over the lazy dog. ').repeat(2).trim(); // 18 words
  const longText = ('The quick brown fox jumps over the lazy dog. ').repeat(50).trim(); // 450 words
  const threeErrors = [
    { offset: 0, length: 3, category: 'correctness', issueType: 'grammar', ruleId: 'G1' },
    { offset: 10, length: 5, category: 'correctness', issueType: 'misspelling', isSpelling: true, ruleId: 'S1' },
    { offset: 20, length: 5, category: 'clarity', issueType: 'style', ruleId: 'C1' },
  ];
  const shortScore = Engine.calculateWritingScore(shortText, threeErrors, { status: 'done' }).score;
  const longScore = Engine.calculateWritingScore(longText, threeErrors, { status: 'done' }).score;
  assert.ok(longScore > shortScore, `Expected long doc (${longScore}) > short doc (${shortScore})`);
  assert.ok(longScore >= 95, `Expected 3 errors in 450 words to score >= 95, got ${longScore}`);
});

test('Requirement 4: Overlapping suggestions are NOT double-counted', () => {
  const text = 'Me and him was planning to visit Japan.';
  const overlapping = [
    { offset: 0, length: 14, category: 'correctness', issueType: 'grammar', scope: 'phrase', ruleId: 'R_PHRASE' },
    { offset: 0, length: 2, category: 'correctness', issueType: 'grammar', scope: 'word', ruleId: 'R_WORD1' },
    { offset: 11, length: 3, category: 'correctness', issueType: 'grammar', scope: 'word', ruleId: 'R_WORD2' },
  ];
  const single = [overlapping[0]];

  const resOverlap = Engine.calculateWritingScore(text, overlapping, { status: 'done' });
  const resSingle = Engine.calculateWritingScore(text, single, { status: 'done' });
  assert.equal(resOverlap.totalSuggestions, 1);
  assert.equal(resOverlap.score, resSingle.score);
});

test('Requirement 5: Dismissed suggestions are not counted as unresolved errors', () => {
  const text = "She don't know what happened yesterday.";
  const state = { text, matches: Engine.processMatches(text, []), undoStack: [] };
  const before = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' });
  assert.ok(before.score < 100);

  Engine.dismissMatchInState(state, state.matches[0], new Set());
  const after = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' });
  assert.equal(after.totalSuggestions, 0);
  assert.equal(after.score, 100);
});

test('Requirement 6: Accepting corrections updates the score monotonically', () => {
  const text = "Their going to the store yesterday, and she don't know. We doesn't have time.";
  const state = { text, matches: Engine.processMatches(text, []), undoStack: [] };

  const s0 = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' }).score;
  Engine.applyCorrectionToState(state, state.matches[0], state.matches[0].replacements[0]);
  const s1 = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' }).score;
  Engine.applyAllCorrectionsToState(state);
  const s2 = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' }).score;

  assert.ok(s1 > s0, `Expected score to improve after 1st fix (${s0} -> ${s1})`);
  assert.ok(s2 > s1, `Expected score to improve after all fixes (${s1} -> ${s2})`);
  assert.equal(s2, 100);
});

test('Requirement 7: Empty text has a clearly defined score state (not 100)', () => {
  for (const empty of ['', '   ', 'hi', null]) {
    const res = Engine.calculateWritingScore(empty, [], { status: 'done' });
    assert.equal(res.state, 'empty');
    assert.equal(res.score, null);
    assert.equal(res.display, '–');
  }
});

test('Requirement 8: API failures and pending checks are NOT presented as perfect writing (100)', () => {
  const badText = "Their going to the store yesterday, and she don't know.";
  const errRes = Engine.calculateWritingScore(badText, [], { status: 'error' });
  assert.equal(errRes.state, 'error');
  assert.equal(errRes.score, null);
  assert.equal(errRes.display, '!');

  const pendingRes = Engine.calculateWritingScore(badText, [], { status: 'checking' });
  assert.equal(pendingRes.state, 'pending');
  assert.equal(pendingRes.score, null);
  assert.equal(pendingRes.display, '…');
});

test('Category counts and issue breakdown are reported accurately', () => {
  const text = 'This is a sample paragraph with multiple different kinds of suggestions to evaluate accurately.';
  const matches = [
    { offset: 0, length: 4, category: 'correctness', issueType: 'grammar', ruleId: 'G1' },
    { offset: 10, length: 6, category: 'correctness', issueType: 'misspelling', isSpelling: true, ruleId: 'S1' },
    { offset: 20, length: 2, category: 'correctness', issueType: 'typographical', ruleId: 'PUNCT_1' },
    { offset: 30, length: 5, category: 'clarity', issueType: 'style', ruleId: 'REDUNDANCY' },
    { offset: 40, length: 5, category: 'engagement', issueType: 'style', ruleId: 'STYLE' },
    { offset: 50, length: 5, category: 'delivery', issueType: 'register', ruleId: 'COLLOQ' },
  ];
  const res = Engine.calculateWritingScore(text, matches, { status: 'done' });
  assert.equal(res.totalSuggestions, 6);
  assert.deepEqual(res.counts, { correctness: 3, clarity: 1, engagement: 1, delivery: 1 });
  assert.equal(res.breakdown.grammar, 1);
  assert.equal(res.breakdown.spelling, 1);
  assert.equal(res.breakdown.punctuation, 1);
  assert.equal(res.breakdown.clarity, 1);
  assert.equal(res.breakdown.engagement, 1);
  assert.equal(res.breakdown.delivery, 1);
});

test('Sentence structure gently penalizes extreme run-on sentences without harming normal prose', () => {
  const runOn = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ') + '.';
  const normal = Array.from({ length: 6 }, () => 'This is a clear and concise ten word test sentence.').join(' ');
  const runOnRes = Engine.calculateWritingScore(runOn, [], { status: 'done' });
  const normalRes = Engine.calculateWritingScore(normal, [], { status: 'done' });
  assert.equal(normalRes.score, 100);
  assert.ok(runOnRes.breakdown.structurePenalty > 0);
  assert.ok(runOnRes.score < 100 && runOnRes.score >= 90);
});

test('Scoring is strictly deterministic for identical inputs', () => {
  const text = "Me and him was planning to visit Japan, and she don't know.";
  const matches = Engine.processMatches(text, []);
  const a = Engine.calculateWritingScore(text, matches, { status: 'done' });
  const b = Engine.calculateWritingScore(text, matches, { status: 'done' });
  assert.deepEqual(a, b);
});
