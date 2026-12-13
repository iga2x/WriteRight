'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../grammar-engine.js');

function makeState(text, rawLtMatches = []) {
  return {
    text,
    matches: Engine.processMatches(text, rawLtMatches),
    undoStack: [],
  };
}

test('Suggestion metadata includes originalText, replacement, category, ruleId, explanation, start, end, confidence', () => {
  const text = "She don't know what happened.";
  const matches = Engine.processMatches(text, []);
  assert.equal(matches.length, 1);
  const m = matches[0];
  assert.equal(m.originalText, "She don't");
  assert.equal(m.errorText, "She don't");
  assert.equal(m.replacement, "She doesn't");
  assert.equal(m.category, 'correctness');
  assert.equal(typeof m.ruleId, 'string');
  assert.ok(m.ruleId.length > 0);
  assert.equal(typeof m.explanation, 'string');
  assert.ok(m.explanation.length > 0);
  assert.equal(m.start, 0);
  assert.equal(m.end, 9);
  assert.equal(m.confidence, 'high');
});

test('Accept one correction modifies only intended text and preserves surrounding text', () => {
  const text = "Prefix: Their going to the store yesterday, and she don't know. Suffix.";
  const state = makeState(text);
  assert.equal(state.matches.length, 2);

  const first = state.matches[0];
  const res = Engine.applyCorrectionToState(state, first, first.replacements[0]);
  assert.equal(res.ok, true);
  assert.equal(
    state.text,
    "Prefix: They went to the store yesterday, and she don't know. Suffix."
  );
  // Remaining match should still be valid and shifted accurately
  assert.equal(state.matches.length, 1);
  const remaining = state.matches[0];
  assert.equal(state.text.slice(remaining.start, remaining.end), remaining.errorText);
  assert.equal(remaining.errorText, "she don't");
});

test('Dismiss one correction removes it without modifying user text', () => {
  const text = "She don't know, and I has been waiting.";
  const state = makeState(text);
  const ignored = new Set();
  assert.equal(state.matches.length, 2);

  const dismissed = Engine.dismissMatchInState(state, state.matches[0], ignored);
  assert.equal(dismissed, true);
  assert.equal(state.text, text);
  assert.equal(state.matches.length, 1);
  assert.equal(state.matches[0].errorText, 'I has');
  assert.equal(ignored.size, 1);
});

test('Accept all corrections applies all non-overlapping fixes safely', () => {
  const text = "Their going to the store yesterday, and she don't know. We doesn't have time.";
  const state = makeState(text);
  assert.equal(state.matches.length, 3);

  const res = Engine.applyAllCorrectionsToState(state);
  assert.equal(res.ok, true);
  assert.equal(res.count, 3);
  assert.equal(
    state.text,
    "They went to the store yesterday, and she doesn't know. We don't have time."
  );
  assert.equal(state.matches.length, 0);
  assert.equal(state.undoStack.length, 1);
  assert.equal(state.undoStack[0].type, 'batch');
});

test('Undo a single correction restores original text and suggestion', () => {
  const original = 'Me and him was planning to visit Japan.';
  const state = makeState(original);
  const m = state.matches[0];

  Engine.applyCorrectionToState(state, m, m.replacements[0]);
  assert.equal(state.text, 'He and I were planning to visit Japan.');
  assert.equal(state.matches.length, 0);

  const undoRes = Engine.undoLastCorrectionInState(state);
  assert.equal(undoRes.ok, true);
  assert.equal(state.text, original);
  assert.equal(state.matches.length, 1);
  assert.equal(state.matches[0].errorText, 'Me and him was');
  assert.equal(state.undoStack.length, 0);
});

test('Undo after Accept All restores full original text and all suggestions', () => {
  const original = "She don't know. The informations are incorrect.";
  const state = makeState(original);
  Engine.applyAllCorrectionsToState(state);
  assert.equal(state.text, "She doesn't know. The information is incorrect.");

  const undoRes = Engine.undoLastCorrectionInState(state);
  assert.equal(undoRes.ok, true);
  assert.equal(state.text, original);
  assert.equal(state.matches.length, 2);
});

test('Undo never silently overwrites text if user edited text after correction', () => {
  const state = makeState('I has been working here.');
  Engine.applyCorrectionToState(state, state.matches[0], 'I have');
  assert.equal(state.text, 'I have been working here.');

  // Simulate user editing the text manually
  Engine.handleUserEditInState(state, 'I have been working here for years.');
  const undoRes = Engine.undoLastCorrectionInState(state);
  assert.equal(undoRes.ok, false);
  assert.equal(state.text, 'I have been working here for years.');
});

test('Apply multiple corrections sequentially preserves offsets and surrounding text', () => {
  const text = "I has a pen. She don't know. We doesn't care.";
  const state = makeState(text);
  assert.equal(state.matches.length, 3);

  while (state.matches.length > 0) {
    const m = state.matches[0];
    const res = Engine.applyCorrectionToState(state, m, m.replacements[0]);
    assert.equal(res.ok, true);
  }
  assert.equal(state.text, "I have a pen. She doesn't know. We don't care.");
  assert.equal(state.undoStack.length, 3);
});

test('Edit text after suggestions appear invalidates touched matches, shifts untouched matches, and blocks stale apply', () => {
  const initial = "She don't know, and I has been waiting.";
  const state = makeState(initial);
  const staleFirst = { ...state.matches[0] };

  // User edits "She don't" -> "They do not"
  const edited = 'They do not know, and I has been waiting.';
  Engine.handleUserEditInState(state, edited);

  // First match invalidated, second match shifted cleanly
  assert.equal(state.matches.length, 1);
  assert.equal(state.matches[0].errorText, 'I has');
  assert.equal(state.text.slice(state.matches[0].start, state.matches[0].end), 'I has');

  // Attempting to apply stale match must fail and leave text untouched
  const staleRes = Engine.applyCorrectionToState(state, staleFirst, "She doesn't");
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.reason, 'stale_match');
  assert.equal(state.text, edited);
});

test('Paste text after suggestions appear shifts trailing matches and prevents corrupting pasted text', () => {
  const initial = "She don't know. The informations are incorrect.";
  const state = makeState(initial);
  const oldSecond = { ...state.matches[1] };

  // User pastes a paragraph at the beginning of the field
  const pastedPrefix = 'Here is an inserted paragraph. ';
  const afterPaste = pastedPrefix + initial;
  Engine.handleUserEditInState(state, afterPaste);

  assert.equal(state.matches.length, 2);
  // Old unshifted match must be rejected (would overwrite unrelated pasted text!)
  const badAttempt = Engine.applyCorrectionToState(state, oldSecond, 'information is');
  assert.equal(badAttempt.ok, false);
  assert.equal(state.text, afterPaste);

  // Applying shifted match succeeds cleanly without touching pasted prefix
  const goodAttempt = Engine.applyCorrectionToState(state, state.matches[1], state.matches[1].replacements[0]);
  assert.equal(goodAttempt.ok, true);
  assert.equal(
    state.text,
    "Here is an inserted paragraph. She don't know. The information is incorrect."
  );
});
