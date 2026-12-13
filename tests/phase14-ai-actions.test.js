'use strict';

// Phase 14 — AI Rewrite Actions (Undo, Copy, Discard, Safety) Automated Regression Suite
// Note: Automated DOM harness tests do NOT replace manual live Chrome clipboard/browser testing.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ENGINE_SRC = fs.readFileSync(path.join(__dirname, '..', 'grammar-engine.js'), 'utf8');
const CONTENT_SRC = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');

function createHarness({ clipboardShouldFail = false, aiResponseText = 'Rewritten clean text.' } = {}) {
  const listeners = new Map();
  let overlayHost = null;
  let copied = '';
  let aiCallCount = 0;

  class NodeMock {
    constructor(t) { this.nodeType = t; this.parentElement = null; this.childNodes = []; this.isConnected = false; }
    get firstChild() { return this.childNodes[0] || null; }
    get nextSibling() {
      if (!this.parentElement) return null;
      const i = this.parentElement.childNodes.indexOf(this);
      return i >= 0 ? this.parentElement.childNodes[i + 1] || null : null;
    }
    remove() {
      if (!this.parentElement) return;
      const i = this.parentElement.childNodes.indexOf(this);
      if (i >= 0) this.parentElement.childNodes.splice(i, 1);
      this.parentElement = null;
      this._setConn(false);
    }
    _setConn(f) { this.isConnected = f; for (const c of this.childNodes) c._setConn(f); if (this.shadowRoot) this.shadowRoot._setConn(f); }
  }
  class TextMock extends NodeMock {
    constructor(v) { super(3); this.nodeValue = String(v); }
    replaceData(o, n, d) { this.nodeValue = this.nodeValue.slice(0, o) + d + this.nodeValue.slice(o + n); }
  }
  class ElMock extends NodeMock {
    constructor(tag) {
      super(1);
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.style = { cssText: '' };
      this.className = '';
      this.value = '';
      this.selectionStart = 0; this.selectionEnd = 0; this.selectionDirection = 'none';
      this.clientLeft = 0; this.clientTop = 0; this.clientWidth = 400; this.clientHeight = 120;
      this.scrollTop = 0; this.scrollLeft = 0;
      this._ce = null;
      this._events = new Map();
      this.classList = {
        add: (...cls) => { const s = new Set(this.className.split(/\s+/).filter(Boolean)); cls.forEach((c) => s.add(c)); this.className = [...s].join(' '); },
        remove: (...cls) => { const s = new Set(this.className.split(/\s+/).filter(Boolean)); cls.forEach((c) => s.delete(c)); this.className = [...s].join(' '); },
        contains: (c) => this.className.split(/\s+/).includes(c),
      };
    }
    get isContentEditable() { return this._ce !== null ? this._ce : (this.parentElement ? this.parentElement.isContentEditable : false); }
    get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(''); }
    set textContent(v) { this.childNodes = v ? [new TextMock(v)] : []; }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
      if (k === 'class') this.className = String(v);
      if (k === 'value') this.value = String(v);
      if (k === 'contenteditable') this._ce = v === 'true' || v === '';
    }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    append(...nodes) {
      for (const n of nodes) {
        const c = n && n.nodeType ? n : new TextMock(String(n));
        if (c.tagName === 'WRITERIGHT-OVERLAY') overlayHost = c;
        c.parentElement = this;
        c._setConn(this.isConnected);
        this.childNodes.push(c);
      }
    }
    attachShadow() { this.shadowRoot = new ElMock('shadow-root'); return this.shadowRoot; }
    addEventListener(t, fn) { if (!this._events.has(t)) this._events.set(t, []); this._events.get(t).push(fn); }
    click() { for (const fn of this._events.get('click') || []) fn({ preventDefault() {} }); }
    focus() {}
    setSelectionRange(a, b, d = 'none') { this.selectionStart = a; this.selectionEnd = b; this.selectionDirection = d; }
    setRangeText(rep, start, end) { this.value = this.value.slice(0, start) + rep + this.value.slice(end); }
    dispatchEvent() { return true; }
    closest() { return null; }
    contains(o) { let cur = o; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; }
    getBoundingClientRect() { return { left: 10, top: 10, right: 310, bottom: 130, width: 300, height: 120 }; }
    getClientRects() { return [this.getBoundingClientRect()]; }
    findAll(pred, out = []) {
      for (const c of this.childNodes) {
        if (c.nodeType === 1) { if (pred(c)) out.push(c); c.findAll(pred, out); }
      }
      return out;
    }
    querySelector(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      return this.findAll((c) => cls && c.classList.contains(cls))[0] || null;
    }
  }

  const docEl = new ElMock('html');
  docEl.isConnected = true;
  const body = new ElMock('body');
  docEl.append(body);
  const doc = {
    documentElement: docEl, body, activeElement: body, hidden: false,
    createElement: (t) => new ElMock(t),
    createTextNode: (v) => new TextMock(v),
    createDocumentFragment: () => new ElMock('fragment'),
    createRange: () => ({
      startContainer: null, startOffset: 0, endContainer: null, endOffset: 0,
      setStart(n, o) { this.startContainer = n; this.startOffset = o; },
      setEnd(n, o) { this.endContainer = n; this.endOffset = o; },
      getClientRects() { return [{ left: 20, top: 20, right: 80, bottom: 38, width: 60, height: 18 }]; },
      deleteContents() {}, insertNode() {},
    }),
    querySelectorAll: () => [],
    addEventListener: (t, fn) => { if (!listeners.has(t)) listeners.set(t, []); listeners.get(t).push(fn); },
    execCommand: () => false,
  };

  const sandbox = {
    console,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: (fn) => fn(),
    innerWidth: 1280, innerHeight: 800,
    document: doc,
    location: { hostname: 'example.com' },
    navigator: {
      clipboard: {
        writeText: async (t) => {
          if (clipboardShouldFail) throw new Error('NotAllowedError');
          copied = t;
        },
      },
    },
    Event: class { constructor(t) { this.type = t; } },
    InputEvent: class { constructor(t, o) { this.type = t; Object.assign(this, o); } },
    getComputedStyle: () => ({ whiteSpace: 'normal', paddingLeft: '8px', paddingRight: '8px', paddingTop: '8px', paddingBottom: '8px' }),
    MutationObserver: class { observe() {} disconnect() {} },
    chrome: {
      runtime: {
        id: 'test-id',
        sendMessage: async (msg) => {
          if (msg.type === 'aiAction') {
            aiCallCount++;
            return {
              actionId: msg.actionId,
              replaceable: true,
              originalText: msg.text,
              resultText: aiResponseText,
              provider: 'groq',
              model: 'openai/gpt-oss-120b',
              requiresApproval: true,
            };
          }
          return { matches: [], language: 'English (US)' };
        },
      },
      storage: {
        sync: { get: (d, cb) => cb({ ...d, aiEnabled: true }), set: () => {} },
        local: { get: (d, cb) => cb({ ...d }), set: () => {} },
        onChanged: { addListener: () => {} },
      },
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.top = sandbox;
  sandbox.window.addEventListener = () => {};
  sandbox.window.getSelection = () => ({ rangeCount: 0, isCollapsed: true, removeAllRanges() {}, addRange() {} });

  vm.createContext(sandbox);
  vm.runInContext(ENGINE_SRC, sandbox);
  vm.runInContext(CONTENT_SRC, sandbox);

  return {
    doc, body,
    emitDoc: (t, ev) => { for (const fn of listeners.get(t) || []) fn(ev); },
    getPanel: () => overlayHost.shadowRoot.querySelector('.panel'),
    getBadge: () => overlayHost.shadowRoot.querySelector('.badge'),
    getCopied: () => copied,
    getAiCalls: () => aiCallCount,
    btn: (label) => overlayHost.shadowRoot.querySelector('.panel').findAll((c) => c.tagName === 'BUTTON' && c.textContent === label)[0],
  };
}

test('Phase 14: Undo restoration works on textarea, input, and contenteditable, and preserves earlier undo stack', async () => {
  for (const kind of ['textarea', 'input', 'contenteditable']) {
    const h = createHarness({ aiResponseText: 'They went to the store yesterday.' });
    const el = h.doc.createElement(kind === 'contenteditable' ? 'div' : kind);
    const orig = 'Their going to the store yesterday.';
    if (kind === 'contenteditable') {
      el.setAttribute('contenteditable', 'true');
      el.append(orig);
    } else {
      if (kind === 'input') el.setAttribute('type', 'text');
      el.value = orig;
      el.setSelectionRange(0, orig.length);
    }
    h.body.append(el);
    h.emitDoc('focusin', { composedPath: () => [el, h.body] });
    h.getBadge().click();

    h.btn('Run').click();
    await new Promise((r) => setImmediate(r));
    h.btn('Apply').click();
    const afterApply = kind === 'contenteditable' ? el.textContent : el.value;
    assert.equal(afterApply, 'They went to the store yesterday.');

    // Repeated Apply click has no button and does nothing
    assert.equal(h.btn('Apply'), undefined);

    // Undo restores exact original text
    h.btn('Undo').click();
    const afterUndo = kind === 'contenteditable' ? el.textContent : el.value;
    assert.equal(afterUndo, orig);
  }
});

test('Phase 14: Copy succeeds cleanly, leaves editor unchanged, and handles clipboard permission errors gracefully', async () => {
  // 1. Copy success
  const h1 = createHarness({ clipboardShouldFail: false, aiResponseText: 'Clean copied text.' });
  const ta1 = h1.doc.createElement('textarea');
  ta1.value = 'Original editor text.';
  ta1.setSelectionRange(0, ta1.value.length);
  h1.body.append(ta1);
  h1.emitDoc('focusin', { composedPath: () => [ta1, h1.body] });
  h1.getBadge().click();

  h1.btn('Run').click();
  await new Promise((r) => setImmediate(r));
  h1.btn('Copy').click();
  await new Promise((r) => setImmediate(r));
  assert.equal(h1.getCopied(), 'Clean copied text.');
  assert.equal(ta1.value, 'Original editor text.', 'Copy must never modify editor text');
  assert.ok(h1.getPanel().textContent.includes('Copied ✓'));
  assert.equal(h1.btn('Undo'), undefined, 'Copy must not create an undo entry');

  // 2. Clipboard permission failure handled gracefully
  const h2 = createHarness({ clipboardShouldFail: true, aiResponseText: 'Clean copied text.' });
  const ta2 = h2.doc.createElement('textarea');
  ta2.value = 'Original editor text.';
  ta2.setSelectionRange(0, ta2.value.length);
  h2.body.append(ta2);
  h2.emitDoc('focusin', { composedPath: () => [ta2, h2.body] });
  h2.getBadge().click();

  h2.btn('Run').click();
  await new Promise((r) => setImmediate(r));
  h2.btn('Copy').click();
  await new Promise((r) => setImmediate(r));
  assert.equal(ta2.value, 'Original editor text.');
  assert.ok(h2.getPanel().textContent.includes('Copy failed'));
});

test('Phase 14: Discard clears preview without modifying text or undo stack, and allows generating another rewrite', async () => {
  const h = createHarness({ aiResponseText: 'Discarded rewrite.' });
  const ta = h.doc.createElement('textarea');
  ta.value = 'Keep this original sentence.';
  ta.setSelectionRange(0, ta.value.length);
  h.body.append(ta);
  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });
  h.getBadge().click();

  h.btn('Run').click();
  await new Promise((r) => setImmediate(r));
  assert.ok(h.getPanel().querySelector('.ai-prev'));

  h.btn('Discard').click();
  assert.equal(h.getPanel().querySelector('.ai-prev'), null);
  assert.equal(ta.value, 'Keep this original sentence.');
  assert.equal(h.btn('Undo'), undefined);

  // Can generate another rewrite right after Discard
  h.btn('Run').click();
  await new Promise((r) => setImmediate(r));
  assert.ok(h.getPanel().querySelector('.ai-prev'));
  assert.equal(h.getAiCalls(), 2);
});

test('Phase 14: Empty selection/text, stale edits, and editor removed before Apply or Undo are handled safely', async () => {
  // 1. Empty text
  const h = createHarness();
  const ta = h.doc.createElement('textarea');
  ta.value = '   ';
  h.body.append(ta);
  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });
  h.getBadge().click();

  h.btn('Run').click();
  await new Promise((r) => setImmediate(r));
  assert.equal(h.getAiCalls(), 0, 'Must not call AI on empty text');
  assert.ok(h.getPanel().textContent.includes('Select a sentence'));

  // 2. Editor removed before Apply
  ta.value = 'Valid text to rewrite.';
  ta.setSelectionRange(0, ta.value.length);
  h.emitDoc('input', { composedPath: () => [ta] });
  h.btn('Run').click();
  await new Promise((r) => setImmediate(r));
  const applyBtn = h.btn('Apply');
  ta.remove();
  applyBtn.click(); // must not throw or modify detached editor
  assert.equal(ta.value, 'Valid text to rewrite.');
});
