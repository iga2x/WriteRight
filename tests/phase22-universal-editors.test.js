'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Adapters = require('../editor-adapters.js');
const Engine = require('../grammar-engine.js');

function makeEl(tagName, opts = {}) {
  const attrs = { ...(opts.attrs || {}) };
  const listeners = new Map();
  return {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    isConnected: opts.isConnected !== false,
    isContentEditable: !!opts.isContentEditable,
    readOnly: !!opts.readOnly,
    disabled: !!opts.disabled,
    name: opts.name || '',
    id: opts.id || '',
    placeholder: opts.placeholder || '',
    value: opts.value || '',
    selectionStart: opts.selectionStart ?? 0,
    selectionEnd: opts.selectionEnd ?? 0,
    selectionDirection: 'none',
    parentElement: opts.parentElement || null,
    firstChild: opts.firstChild || null,
    nextSibling: null,
    getAttribute(k) { return k in attrs ? attrs[k] : null; },
    hasAttribute(k) { return k in attrs; },
    closest(sel) {
      if (!opts.closestMatches) return null;
      return opts.closestMatches.some((s) => sel.includes(s)) ? this : null;
    },
    setSelectionRange(s, e, d) {
      this.selectionStart = s;
      this.selectionEnd = e;
      this.selectionDirection = d || 'none';
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev).add(fn);
    },
    removeEventListener(ev, fn) {
      if (listeners.has(ev)) listeners.get(ev).delete(fn);
    },
    dispatchEvent(evt) {
      const set = listeners.get(evt.type);
      if (set) for (const fn of set) fn(evt);
      return true;
    },
    _listenerCount(ev) { return listeners.has(ev) ? listeners.get(ev).size : 0; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 300, bottom: 100, width: 300, height: 100 }; },
    focus() {},
  };
}

test('Phase 22: Universal classification covers standard inputs, navigation search exclusion, sensitive fields, and 10 semantic categories', () => {
  // Standard textarea & text input
  const ta = makeEl('textarea', { placeholder: 'Write a comment' });
  const cTa = Adapters.classifyElement(ta);
  assert.equal(cTa.supported, true);
  assert.equal(cTa.kind, 'textarea');
  assert.equal(cTa.category, 'comment-editor');

  // Navigation search input is excluded by default
  const navSearch = makeEl('input', { attrs: { type: 'search' }, closestMatches: ['nav', '[role="search"]'] });
  const cNav = Adapters.classifyElement(navSearch);
  assert.equal(cNav.supported, false);
  assert.equal(cNav.category, 'search-input');
  assert.match(cNav.reason, /Navigation search/i);

  // Standalone search prompt input is allowed with minChars 15
  const promptSearch = makeEl('input', { attrs: { type: 'search' } });
  const cSearch = Adapters.classifyElement(promptSearch);
  assert.equal(cSearch.supported, true);
  assert.equal(cSearch.minChars, 15);

  // Sensitive / email / OTP / password inputs excluded
  for (const bad of [
    makeEl('input', { attrs: { type: 'password' } }),
    makeEl('input', { attrs: { type: 'email' } }),
    makeEl('input', { attrs: { type: 'text', autocomplete: 'one-time-code' }, name: 'otp' }),
    makeEl('input', { attrs: { type: 'text' }, name: 'credit_card_cvv' }),
  ]) {
    assert.equal(Adapters.classifyElement(bad).supported, false);
  }

  // Semantic categories: AI chat, social composer, messaging, email composer
  assert.equal(
    Adapters.classifyElement(makeEl('div', { isContentEditable: true, attrs: { 'aria-label': 'Message ChatGPT' } })).category,
    'ai-chat-input'
  );
  assert.equal(
    Adapters.classifyElement(makeEl('div', { isContentEditable: true, attrs: { 'aria-label': "What's on your mind?" } })).category,
    'social-composer'
  );
  assert.equal(
    Adapters.classifyElement(makeEl('div', { isContentEditable: true, attrs: { 'aria-label': 'Type a message' } })).category,
    'messaging-editor'
  );
  assert.equal(
    Adapters.classifyElement(makeEl('div', { isContentEditable: true, attrs: { 'aria-label': 'Message Body' } })).category,
    'email-composer'
  );

  // Non-editable aria-multiline="true" reports honest unsupported reason
  const virtualSurface = makeEl('div', { isContentEditable: false, attrs: { 'aria-multiline': 'true' } });
  const cVirt = Adapters.classifyElement(virtualSurface);
  assert.equal(cVirt.supported, false);
  assert.match(cVirt.reason, /additional compatibility support/i);
});

test('Phase 22: Rich-text engines (Lexical, Slate, ProseMirror, Quill, CKEditor, TinyMCE, Draft.js) & canvas/code exclusions', () => {
  const engines = [
    ['[data-lexical-editor="true"]', 'lexical', true],
    ['[data-slate-editor="true"]', 'slate', true],
    ['.ProseMirror', 'prosemirror', true],
    ['.ql-editor', 'quill', false],
    ['.ck-editor__editable', 'ckeditor', true],
    ['.mce-content-body', 'tinymce', false],
    ['.public-DraftEditor-content', 'draftjs', true],
  ];

  for (const [sel, expectedEngine, expectedVirtualized] of engines) {
    const el = makeEl('div', { isContentEditable: true, closestMatches: [sel] });
    const info = Adapters.classifyElement(el);
    assert.equal(info.supported, true, `Expected ${expectedEngine} to be detected`);
    assert.equal(info.richEngine, expectedEngine);
    assert.equal(info.virtualized, expectedVirtualized);
  }

  // Google Docs / Word Online canvas & CodeMirror/Monaco skipped honestly
  for (const blocked of ['.kix-appview-editor', '.WACViewPanel', '.CodeMirror', '.monaco-editor']) {
    const el = makeEl('div', { isContentEditable: true, closestMatches: [blocked] });
    assert.equal(Adapters.classifyElement(el).supported, false);
  }
});

test('Phase 22: Virtualized rich-text adapter refuses unsafe DOM mutation when execCommand is unavailable', () => {
  const tn = { nodeType: 3, nodeValue: 'I has a meeting.', nextSibling: null };
  const lexicalEl = makeEl('div', {
    isContentEditable: true,
    closestMatches: ['[data-lexical-editor="true"]'],
    firstChild: tn,
  });
  const info = Adapters.classifyElement(lexicalEl);
  const adapter = Adapters.createEditorAdapter(lexicalEl, info);

  const prevDoc = global.document;
  global.document = {
    createRange: () => ({
      setStart(n, o) { this.startContainer = n; this.startOffset = o; },
      setEnd(n, o) { this.endContainer = n; this.endOffset = o; },
    }),
    execCommand: () => false,
  };
  try {
    const ok = adapter.replace(0, 5, 'I have');
    assert.equal(ok, false, 'Virtualized editor must NOT directly mutate DOM when execCommand fails');
    assert.equal(tn.nodeValue, 'I has a meeting.');
  } finally {
    global.document = prevDoc;
  }
});

test('Phase 22: Optional site-adapter registry defaults to generic adapters and isolates custom adapters', () => {
  const ta = makeEl('textarea', { value: 'Hello world' });
  const info = Adapters.classifyElement(ta);

  // Generic default when no site adapter is registered
  assert.deepEqual(Adapters.listSiteAdapters(), []);
  const generic = Adapters.createEditorAdapter(ta, info, { hostname: 'example.com' });
  assert.equal(generic.kind, 'textarea');

  // Register optional site adapter for a specific hostname only
  Adapters.registerSiteAdapter('test-site', {
    matches: (_el, host) => host === 'special.example',
    create: (el) => ({ kind: 'custom-special', el, getText: () => el.value }),
  });
  try {
    assert.deepEqual(Adapters.listSiteAdapters(), ['test-site']);
    assert.equal(Adapters.createEditorAdapter(ta, info, { hostname: 'special.example' }).kind, 'custom-special');
    assert.equal(Adapters.createEditorAdapter(ta, info, { hostname: 'other.example' }).kind, 'textarea');
  } finally {
    Adapters.unregisterSiteAdapter('test-site');
  }
});

test('Phase 22: Shadow DOM traversal, same-origin vs cross-origin iframe inspection, and EditorLifecycle cleanup', () => {
  // Open Shadow DOM traversal
  const innerInput = makeEl('textarea');
  const shadowHost = { shadowRoot: { activeElement: innerInput } };
  const fakeDoc = { activeElement: shadowHost };
  assert.equal(Adapters.deepActiveElement(fakeDoc), innerInput);

  // Same-origin iframe accessible
  const sameOriginIframe = {
    tagName: 'IFRAME',
    contentDocument: { location: { href: 'https://example.com/frame' }, activeElement: innerInput },
  };
  const sameRes = Adapters.findFocusedIframeElement(sameOriginIframe);
  assert.equal(sameRes.accessible, true);
  assert.equal(sameRes.element, innerInput);

  // Cross-origin iframe throws SecurityError -> honest permission message
  const crossOriginIframe = {
    tagName: 'IFRAME',
    get contentDocument() { throw new Error('SecurityError: Blocked a frame with origin'); },
  };
  const crossRes = Adapters.inspectIframe(crossOriginIframe);
  assert.equal(crossRes.accessible, false);
  assert.equal(crossRes.crossOrigin, true);
  assert.match(crossRes.reason, /Frame permission required/i);

  // EditorLifecycle: single observer watching childList + attributeFilter, clean stop()
  let observedOpts = null;
  let disconnected = false;
  let mutCalls = 0;
  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; }
    observe(_target, opts) { observedOpts = opts; }
    disconnect() { disconnected = true; }
  }
  const lc = new Adapters.EditorLifecycle({
    target: {},
    ObserverCtor: FakeMutationObserver,
    onMutation: () => { mutCalls++; },
  });
  assert.equal(lc.start(), true);
  assert.equal(lc.start(), false, 'Must not attach duplicate MutationObservers');
  assert.equal(observedOpts.childList, true);
  assert.equal(observedOpts.attributes, true);
  assert.ok(observedOpts.attributeFilter.includes('contenteditable'));
  lc.stop();
  assert.equal(disconnected, true);
  assert.equal(lc.isRunning(), false);
  void mutCalls;
});

test('Phase 22: Framework-safe correction, selection preservation, Undo, multiple editors, and listener cleanup', () => {
  const ed1 = makeEl('textarea', { value: 'I has a meeting.', selectionStart: 16, selectionEnd: 16 });
  const ed2 = makeEl('textarea', { value: 'He go to school.', selectionStart: 16, selectionEnd: 16 });

  const a1 = Adapters.createEditorAdapter(ed1, Adapters.classifyElement(ed1));
  const a2 = Adapters.createEditorAdapter(ed2, Adapters.classifyElement(ed2));

  let inputCount = 0;
  a1.onTextChange(() => { inputCount++; });
  assert.equal(ed1._listenerCount('input'), 1);

  const matches1 = Engine.processMatches(a1.getText(), []);
  assert.equal(matches1.length, 1);
  assert.equal(a1.replace(matches1[0].offset, matches1[0].offset + matches1[0].length, matches1[0].replacements[0]), true);
  assert.equal(a1.getText(), 'I have a meeting.');
  assert.equal(a2.getText(), 'He go to school.', 'Unrelated editor must remain untouched');
  assert.equal(inputCount, 1);
  assert.equal(ed1.selectionStart, 17, 'Cursor at end should shift cleanly by +1');

  // Undo via grammar-engine state
  const state = { text: 'I has a meeting.', matches: matches1, undoStack: [] };
  Engine.applyCorrectionToState(state, matches1[0], 'I have');
  assert.equal(state.text, 'I have a meeting.');
  const undoRes = Engine.undoLastCorrectionInState(state);
  assert.equal(undoRes.ok, true);
  assert.equal(state.text, 'I has a meeting.');

  // Clean up listeners
  a1.destroy();
  assert.equal(ed1._listenerCount('input'), 0);
});
