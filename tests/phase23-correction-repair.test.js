'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../grammar-engine.js');
const Adapters = require('../editor-adapters.js');

function makeMatch(id, text, target, replacement, offset) {
  const idx = typeof offset === 'number' ? offset : text.indexOf(target);
  return {
    id,
    offset: idx,
    start: idx,
    end: idx + target.length,
    length: target.length,
    errorText: target,
    originalText: target,
    replacements: [replacement],
    replacement,
    category: 'correctness',
    confidence: 'high',
    ambiguous: false,
    ruleId: 'WR_TEST',
  };
}

test('Phase 23 Test A: "woh am i to yuo" -> "who am I to you" (offline detection + Accept All + Undo)', () => {
  const original = 'woh am i to yuo';
  const matches = Engine.processMatches(original, []);
  const plan = Engine.planBatchReplacement(original, matches);
  assert.equal(plan.ok, true);
  assert.equal(plan.expectedText, 'who am I to you');

  const state = { text: original, matches, undoStack: [] };
  const res = Engine.applyAllCorrectionsToState(state);
  assert.equal(res.ok, true);
  assert.equal(state.text, 'who am I to you');
  assert.equal(Engine.verifyReplacementResult(state.text, 'who am I to you').ok, true);

  const undo = Engine.undoLastCorrectionInState(state);
  assert.equal(undo.ok, true);
  assert.equal(state.text, original);
});

test('Phase 23 Test B & C: adjacent replacements and different word lengths', () => {
  // Test B: adjacent replacements
  const bText = 'teh quik brown fox';
  const bMatches = [
    makeMatch(1, bText, 'teh', 'the', 0),
    makeMatch(2, bText, 'quik', 'quick', 4),
  ];
  assert.equal(Engine.planBatchReplacement(bText, bMatches).expectedText, 'the quick brown fox');

  // Test C: different word lengths
  const cText = 'I recieve teh mesage';
  const cMatches = [
    makeMatch(1, cText, 'recieve', 'receive', 2),
    makeMatch(2, cText, 'teh', 'the', 10),
    makeMatch(3, cText, 'mesage', 'message', 14),
  ];
  assert.equal(Engine.planBatchReplacement(cText, cMatches).expectedText, 'I receive the message');
});

test('Phase 23 Test D, E & F: repeated words, punctuation/whitespace preservation, and Unicode UTF-16 offsets', () => {
  // Test D: repeated words — replace only intended "teh"
  const dText = 'bad bad teh bad';
  const dMatches = [makeMatch(1, dText, 'teh', 'the', 8)];
  assert.equal(Engine.planBatchReplacement(dText, dMatches).expectedText, 'bad bad the bad');

  // Test E: punctuation and double whitespace preserved
  const eText = 'woh,  are  yuo?';
  const eMatches = [
    makeMatch(1, eText, 'woh', 'who', 0),
    makeMatch(2, eText, 'yuo', 'you', 11),
  ];
  assert.equal(Engine.planBatchReplacement(eText, eMatches).expectedText, 'who,  are  you?');

  // Test F: Unicode emoji (😊 is 2 UTF-16 code units)
  const fText = 'Helo 😊 teh world';
  const tehIdx = fText.indexOf('teh');
  assert.equal(tehIdx, 8, 'Emoji 😊 occupies 2 UTF-16 code units');
  const fMatches = [
    makeMatch(1, fText, 'Helo', 'Hello', 0),
    makeMatch(2, fText, 'teh', 'the', tehIdx),
  ];
  assert.equal(Engine.planBatchReplacement(fText, fMatches).expectedText, 'Hello 😊 the world');
});

test('Phase 23 Test G & I: stale suggestion rejected safely and Undo restores exact original after multiple edits', () => {
  const original = 'woh am i to yuo';
  const matches = Engine.processMatches(original, []);
  const stale = { ...matches[0] };

  const state = { text: original, matches, undoStack: [] };
  Engine.handleUserEditInState(state, 'edited text completely');
  const staleRes = Engine.applyCorrectionToState(state, stale, 'who');
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.reason, 'stale_match');
  assert.equal(state.text, 'edited text completely');

  // Multiple sequential individual accepts -> Undo twice restores exact original
  const s2 = { text: 'teh quik brown fox', matches: [makeMatch(1, 'teh quik brown fox', 'teh', 'the', 0), makeMatch(2, 'teh quik brown fox', 'quik', 'quick', 4)], undoStack: [] };
  assert.equal(Engine.applyCorrectionToState(s2, s2.matches[0], 'the').ok, true);
  assert.equal(s2.text, 'the quik brown fox');
  assert.equal(Engine.applyCorrectionToState(s2, s2.matches[0], 'quick').ok, true);
  assert.equal(s2.text, 'the quick brown fox');
  assert.equal(Engine.undoLastCorrectionInState(s2).ok, true);
  assert.equal(s2.text, 'the quik brown fox');
  assert.equal(Engine.undoLastCorrectionInState(s2).ok, true);
  assert.equal(s2.text, 'teh quik brown fox');
});

test('Phase 23 Test H & J: Lexical stale-caret corruption ("who am Iwho") is detected, rolled back, and never fakes Score 100', () => {
  // 1. Simulate Lexical editor where execCommand('insertText') ignores DOM Range and appends at stale caret
  const tn = { nodeType: 3, nodeValue: 'woh am i to yuo', nextSibling: null };
  let undoCalled = false;
  let selectionChangeFired = false;
  const lexicalEl = {
    nodeType: 1,
    tagName: 'DIV',
    isConnected: true,
    isContentEditable: true,
    firstChild: tn,
    nextSibling: null,
    getAttribute: (k) => (k === 'data-lexical-editor' ? 'true' : null),
    closest: (sel) => (sel.includes('data-lexical-editor') ? lexicalEl : null),
    focus() {},
    dispatchEvent() { return true; },
  };

  const adapter = Adapters.createEditorAdapter(lexicalEl, Adapters.classifyElement(lexicalEl));
  assert.equal(adapter.virtualized, true);

  const prevDoc = global.document;
  const prevWin = global.window;
  global.window = {
    getSelection: () => ({ removeAllRanges() {}, addRange() {} }),
  };
  global.document = {
    createRange: () => ({
      setStart(n, o) { this.startContainer = n; this.startOffset = o; },
      setEnd(n, o) { this.endContainer = n; this.endOffset = o; },
    }),
    dispatchEvent: (e) => { if (e && e.type === 'selectionchange') selectionChangeFired = true; return true; },
    execCommand: (cmd, _ui, val) => {
      if (cmd === 'insertText') {
        // Simulate buggy stale-caret duplication!
        tn.nodeValue = 'who am I' + val + ' to you' + val;
        return true;
      }
      if (cmd === 'undo') {
        undoCalled = true;
        tn.nodeValue = 'woh am i to yuo';
        return true;
      }
      return false;
    },
  };

  try {
    const ok = adapter.replace(0, 3, 'who');
    assert.equal(selectionChangeFired, true, 'Must dispatch selectionchange before execCommand');
    assert.equal(ok, false, 'Must detect actualText !== expectedText and return false');
    assert.equal(undoCalled, true, 'Must roll back corrupted mutation via undo');
    assert.equal(adapter.getText(), 'woh am i to yuo', 'Original text must be preserved after rollback');
  } finally {
    global.document = prevDoc;
    global.window = prevWin;
  }

  // 2. Verify TextareaAdapter and InputAdapter atomic Accept All
  for (const tag of ['TEXTAREA', 'INPUT']) {
    const ctrl = {
      nodeType: 1,
      tagName: tag,
      isConnected: true,
      value: 'woh am i to yuo',
      selectionStart: 15,
      selectionEnd: 15,
      selectionDirection: 'none',
      getAttribute: (k) => (k === 'type' ? 'text' : null),
      closest: () => null,
      setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; },
      dispatchEvent() { return true; },
    };
    const ad = Adapters.createEditorAdapter(ctrl, Adapters.classifyElement(ctrl));
    const plan = Engine.planBatchReplacement(ad.getText(), Engine.processMatches(ad.getText(), []));
    assert.equal(ad.replaceAllAtomic(plan.expectedText), true);
    assert.equal(ad.getText(), 'who am I to you');
  }

  // 3. Score must NEVER be 100 when status is 'error' or 'checking'
  assert.equal(Engine.calculateWritingScore('who am Iwho to youwho', [], { status: 'error' }).score, null);
  assert.equal(Engine.calculateWritingScore('who am I to you', [], { status: 'checking' }).score, null);
});
