'use strict';

// Phase 18 — Universal Website & Writing Editor Compatibility Tests (Automated / Simulated DOM)
// Strictly separated from manual live Chrome website tests.

const test = require('node:test');
const assert = require('node:assert/strict');
const Adapters = require('../editor-adapters.js');

function makeMockEl(tag, attrs = {}, extra = {}) {
  const map = new Map(Object.entries(attrs));
  const events = [];
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    value: extra.value || '',
    name: attrs.name || '',
    id: attrs.id || '',
    placeholder: attrs.placeholder || '',
    readOnly: !!extra.readOnly,
    disabled: !!extra.disabled,
    isConnected: extra.isConnected !== false,
    isContentEditable: !!extra.isContentEditable,
    selectionStart: extra.selectionStart || 0,
    selectionEnd: extra.selectionEnd || 0,
    selectionDirection: 'none',
    parentElement: extra.parentElement || null,
    className: attrs.class || '',
    getAttribute: (k) => (map.has(k) ? map.get(k) : null),
    hasAttribute: (k) => map.has(k),
    closest: (sel) => {
      const classes = (attrs.class || '').split(/\s+/);
      for (const s of sel.split(',').map((x) => x.trim())) {
        if (s.startsWith('.') && classes.includes(s.slice(1))) return el;
        const m = s.match(/^\[([^=]+)="([^"]+)"\]$/);
        if (m && map.get(m[1]) === m[2]) return el;
      }
      return extra.parentElement && extra.parentElement.closest ? extra.parentElement.closest(sel) : null;
    },
    focus() {},
    setSelectionRange(a, b, d = 'none') { this.selectionStart = a; this.selectionEnd = b; this.selectionDirection = d; },
    dispatchEvent(ev) { events.push(ev); return true; },
    _events: events,
  };
  return el;
}

test('Phase 18: classifyElement universally detects textarea, text, search (minChars 15), contenteditable, plaintext-only, and ARIA role="textbox"', () => {
  const ta = makeMockEl('textarea');
  assert.equal(Adapters.classifyElement(ta).supported, true);
  assert.equal(Adapters.classifyElement(ta).kind, 'textarea');

  const textIn = makeMockEl('input', { type: 'text' });
  assert.equal(Adapters.classifyElement(textIn).supported, true);
  assert.equal(Adapters.classifyElement(textIn).kind, 'input');

  const searchIn = makeMockEl('input', { type: 'search', placeholder: 'Ask a question' });
  const searchInfo = Adapters.classifyElement(searchIn);
  assert.equal(searchInfo.supported, true);
  assert.equal(searchInfo.kind, 'search');
  assert.equal(searchInfo.minChars, 15, 'Search inputs require sensible minimum length');

  const ce = makeMockEl('div', { contenteditable: 'true' }, { isContentEditable: true });
  assert.equal(Adapters.classifyElement(ce).kind, 'contenteditable');

  const cePlain = makeMockEl('div', { contenteditable: 'plaintext-only' }, { isContentEditable: true });
  assert.equal(Adapters.classifyElement(cePlain).supported, true);

  const ariaBox = makeMockEl('div', { role: 'textbox', 'aria-multiline': 'true', contenteditable: 'true' }, { isContentEditable: true });
  assert.equal(Adapters.classifyElement(ariaBox).kind, 'aria-textbox');
});

test('Phase 18: classifyElement ignores password, hidden, email, read-only, disabled, aria-readonly, code editors, Google Docs, and non-editable role="textbox" with honest reasons', () => {
  const cases = [
    makeMockEl('input', { type: 'password' }),
    makeMockEl('input', { type: 'hidden' }),
    makeMockEl('input', { type: 'email' }),
    makeMockEl('textarea', {}, { readOnly: true }),
    makeMockEl('textarea', {}, { disabled: true }),
    makeMockEl('div', { contenteditable: 'true', 'aria-readonly': 'true' }, { isContentEditable: true }),
    makeMockEl('div', { contenteditable: 'true', 'aria-disabled': 'true' }, { isContentEditable: true }),
    makeMockEl('div', { class: 'monaco-editor', contenteditable: 'true' }, { isContentEditable: true }),
    makeMockEl('div', { class: 'kix-appview-editor', contenteditable: 'true' }, { isContentEditable: true }),
    makeMockEl('textarea', { 'data-writeright': 'off' }),
    makeMockEl('div', { role: 'textbox' }, { isContentEditable: false }),
  ];

  for (const el of cases) {
    const res = Adapters.classifyElement(el);
    assert.equal(res.supported, false);
    assert.equal(res.kind, 'unsupported');
    assert.ok(res.reason.length > 5, 'Unsupported element must provide an honest explanation');
  }

  assert.equal(Adapters.isBrowserInternalUrl('chrome://extensions'), true);
  assert.equal(Adapters.isBrowserInternalUrl('edge://settings'), true);
  assert.equal(Adapters.isBrowserInternalUrl('https://example.com'), false);
});

test('Phase 18: Framework compatibility (React/Vue/Angular/Svelte) fires composed input + change events and preserves cursor', () => {
  // Minimal global Event/document shims for Node
  const origDoc = globalThis.document;
  globalThis.document = { execCommand: () => false };
  try {
    const ta = makeMockEl('textarea', {}, { value: 'Prefix: Their going to the store. Suffix.', selectionStart: 39, selectionEnd: 39 });
    const adapter = Adapters.createEditorAdapter(ta, { kind: 'textarea', minChars: 3 });

    const ok = adapter.replace(8, 19, "They're going");
    assert.equal(ok, true);
    assert.equal(ta.value, "Prefix: They're going to the store. Suffix.");

    // Cursor at end (39) shifted by delta (+2) -> 41
    assert.equal(ta.selectionStart, 41);
    assert.equal(ta.selectionEnd, 41);

    // Must dispatch both input and change events for React/Vue/Angular/Svelte state sync
    const types = ta._events.map((e) => e.type);
    assert.ok(types.includes('input'), 'Must dispatch input event');
    assert.ok(types.includes('change'), 'Must dispatch change event');
    adapter.destroy();
  } finally {
    globalThis.document = origDoc;
  }
});

test('Phase 18: RichTextAdapter preserves parent inline formatting (<b>) via Text.replaceData and dispatches framework events', () => {
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const textNode = {
    nodeType: 3,
    nodeValue: 'She don\'t know.',
    parentElement: null,
    previousSibling: null,
    nextSibling: null,
    replaceData(offset, count, rep) {
      this.nodeValue = this.nodeValue.slice(0, offset) + rep + this.nodeValue.slice(offset + count);
    },
  };
  const boldEl = {
    nodeType: 1,
    tagName: 'B',
    firstChild: textNode,
    nextSibling: null,
    previousSibling: null,
    getAttribute: () => null,
  };
  textNode.parentElement = boldEl;

  const events = [];
  const rootEl = {
    nodeType: 1,
    tagName: 'DIV',
    isConnected: true,
    firstChild: boldEl,
    focus() {},
    dispatchEvent(ev) { events.push(ev); return true; },
  };

  globalThis.document = {
    execCommand: () => false,
    createRange: () => ({
      startContainer: null, startOffset: 0, endContainer: null, endOffset: 0,
      setStart(n, o) { this.startContainer = n; this.startOffset = o; },
      setEnd(n, o) { this.endContainer = n; this.endOffset = o; },
    }),
  };
  globalThis.window = { getSelection: () => ({ removeAllRanges() {}, addRange() {} }) };

  try {
    const adapter = Adapters.createEditorAdapter(rootEl, { kind: 'contenteditable', minChars: 3 });
    assert.equal(adapter.getText(), "She don't know.");
    const ok = adapter.replace(0, 9, "She doesn't");
    assert.equal(ok, true);
    assert.equal(textNode.nodeValue, "She doesn't know.");
    assert.equal(boldEl.firstChild, textNode, 'Inline <b> wrapper and text node preserved intact');
    assert.ok(events.some((e) => e.type === 'input'));
    assert.ok(events.some((e) => e.type === 'change'));
    adapter.destroy();
  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
  }
});
