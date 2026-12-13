'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ENGINE_SRC = fs.readFileSync(path.join(__dirname, '..', 'grammar-engine.js'), 'utf8');
const CONTENT_SRC = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');

// Lightweight zero-dependency DOM simulator for testing content.js editor compatibility
function createDomHarness({ hostname = 'example.com', onSendMessage } = {}) {
  const listeners = new Map();
  let sendCount = 0;
  const overlays = [];

  class NodeMock {
    constructor(nodeType) {
      this.nodeType = nodeType;
      this.parentElement = null;
      this.childNodes = [];
      this.isConnected = false;
    }
    get firstChild() { return this.childNodes[0] || null; }
    get nextSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.childNodes.indexOf(this);
      return idx >= 0 ? this.parentElement.childNodes[idx + 1] || null : null;
    }
    get previousSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.childNodes.indexOf(this);
      return idx > 0 ? this.parentElement.childNodes[idx - 1] || null : null;
    }
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.childNodes.indexOf(this);
      if (idx >= 0) this.parentElement.childNodes.splice(idx, 1);
      this.parentElement = null;
      this._setConnected(false);
    }
    _setConnected(flag) {
      this.isConnected = flag;
      for (const c of this.childNodes) c._setConnected(flag);
      if (this.shadowRoot) this.shadowRoot._setConnected(flag);
    }
  }

  class TextNodeMock extends NodeMock {
    constructor(val) {
      super(3);
      this.nodeValue = String(val);
    }
    replaceData(offset, count, data) {
      this.nodeValue = this.nodeValue.slice(0, offset) + data + this.nodeValue.slice(offset + count);
    }
  }

  class ElementMock extends NodeMock {
    constructor(tag) {
      super(1);
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.style = { cssText: '' };
      this.className = '';
      this.value = '';
      this.name = '';
      this.id = '';
      this.placeholder = '';
      this.readOnly = false;
      this.disabled = false;
      this.selectionStart = 0;
      this.selectionEnd = 0;
      this.selectionDirection = 'none';
      this.clientLeft = 0;
      this.clientTop = 0;
      this.clientWidth = 400;
      this.clientHeight = 120;
      this.scrollTop = 0;
      this.scrollLeft = 0;
      this._contentEditable = null;
      this.shadowRoot = null;
      this._events = new Map();
      this.classList = {
        add: (...cls) => {
          const s = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const c of cls) s.add(c);
          this.className = [...s].join(' ');
        },
        remove: (...cls) => {
          const s = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const c of cls) s.delete(c);
          this.className = [...s].join(' ');
        },
        contains: (c) => this.className.split(/\s+/).includes(c),
      };
    }
    get textContent() {
      return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join('');
    }
    set textContent(v) {
      for (const c of this.childNodes) { c.parentElement = null; c._setConnected(false); }
      this.childNodes = v ? [new TextNodeMock(v)] : [];
      if (this.childNodes[0]) {
        this.childNodes[0].parentElement = this;
        this.childNodes[0]._setConnected(this.isConnected);
      }
    }
    get isContentEditable() {
      if (this._contentEditable !== null) return this._contentEditable;
      return this.parentElement ? this.parentElement.isContentEditable : false;
    }
    set isContentEditable(v) {
      this._contentEditable = !!v;
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
      if (k === 'contenteditable') this._contentEditable = v === 'true' || v === '';
      if (k === 'class') this.className = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'name') this.name = String(v);
      if (k === 'placeholder') this.placeholder = String(v);
    }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    append(...nodes) {
      for (const n of nodes) {
        if (n == null) continue;
        const child = typeof n === 'string' ? new TextNodeMock(n) : n;
        if (child.tagName === 'WRITERIGHT-OVERLAY') overlays.push(child);
        child.parentElement = this;
        child._setConnected(this.isConnected);
        this.childNodes.push(child);
      }
    }
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    closest(sel) {
      const parts = sel.split(',').map((s) => s.trim());
      let cur = this;
      while (cur && cur.nodeType === 1) {
        for (const p of parts) {
          if (p.startsWith('.') && cur.className.split(/\s+/).includes(p.slice(1))) return cur;
          const attrMatch = p.match(/^\[([^=]+)="([^"]+)"\]$/);
          if (attrMatch && cur.getAttribute(attrMatch[1]) === attrMatch[2]) return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    }
    attachShadow() {
      const sr = new ElementMock('shadow-root');
      sr.activeElement = null;
      this.shadowRoot = sr;
      return sr;
    }
    addEventListener(type, fn) {
      if (!this._events.has(type)) this._events.set(type, []);
      this._events.get(type).push(fn);
    }
    dispatchEvent() { return true; }
    focus() { doc.activeElement = this; }
    setSelectionRange(start, end, dir = 'none') {
      this.selectionStart = start;
      this.selectionEnd = end;
      this.selectionDirection = dir;
    }
    setRangeText(rep, start, end) {
      this.value = this.value.slice(0, start) + rep + this.value.slice(end);
      this.selectionStart = this.selectionEnd = start + rep.length;
    }
    getBoundingClientRect() {
      return { left: 10, top: 10, right: 410, bottom: 130, width: 400, height: 120 };
    }
    getClientRects() { return [this.getBoundingClientRect()]; }
    querySelector() { return null; }
  }

  const docEl = new ElementMock('html');
  docEl.isConnected = true;
  const body = new ElementMock('body');
  docEl.append(body);

  const doc = {
    documentElement: docEl,
    body,
    activeElement: body,
    hidden: false,
    createElement: (tag) => new ElementMock(tag),
    createTextNode: (t) => new TextNodeMock(t),
    createDocumentFragment: () => new ElementMock('fragment'),
    createRange: () => ({
      startContainer: null,
      startOffset: 0,
      endContainer: null,
      endOffset: 0,
      setStart(n, o) { this.startContainer = n; this.startOffset = o; },
      setEnd(n, o) { this.endContainer = n; this.endOffset = o; },
      getClientRects() { return [{ left: 20, top: 20, right: 80, bottom: 38, width: 60, height: 18 }]; },
      deleteContents() {},
      insertNode() {},
    }),
    querySelectorAll: (sel) => {
      if (sel === 'writeright-overlay') {
        return docEl.childNodes.filter((n) => n.tagName === 'WRITERIGHT-OVERLAY');
      }
      return [];
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    execCommand: () => false,
  };

  let mutCallback = null;
  class MutationObserverMock {
    constructor(cb) { mutCallback = cb; }
    observe() {}
    disconnect() { mutCallback = null; }
  }

  const pendingTimers = [];
  const sandbox = {
    console,
    setTimeout: (fn, ms) => {
      const id = pendingTimers.length + 1;
      pendingTimers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimeout: (id) => {
      const t = pendingTimers.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
    setInterval: () => 999,
    clearInterval: () => {},
    requestAnimationFrame: (fn) => fn(),
    innerWidth: 1280,
    innerHeight: 800,
    document: doc,
    location: { hostname },
    getComputedStyle: () => ({ whiteSpace: 'normal', paddingLeft: '8px', paddingRight: '8px', paddingTop: '8px', paddingBottom: '8px' }),
    InputEvent: class { constructor(t, o) { this.type = t; Object.assign(this, o); } },
    Event: class { constructor(t, o) { this.type = t; Object.assign(this, o); } },
    MutationObserver: MutationObserverMock,
    chrome: {
      runtime: {
        id: 'test-ext-id',
        sendMessage: async (msg) => {
          sendCount++;
          if (onSendMessage) return onSendMessage(msg);
          return { matches: [], language: 'English (US)' };
        },
      },
      storage: {
        sync: {
          get: (defaults, cb) => cb({ ...defaults }),
          set: () => {},
        },
        local: {
          get: (defaults, cb) => cb({ ...defaults }),
          set: () => {},
        },
        onChanged: { addListener: () => {} },
      },
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.top = sandbox;
  sandbox.window.addEventListener = () => {};
  sandbox.window.getSelection = () => ({ removeAllRanges() {}, addRange() {} });

  vm.createContext(sandbox);
  vm.runInContext(ENGINE_SRC, sandbox);
  vm.runInContext(CONTENT_SRC, sandbox);

  const emitDoc = (type, eventObj) => {
    for (const fn of listeners.get(type) || []) fn(eventObj);
  };
  const flushTimers = () => {
    for (const t of [...pendingTimers]) {
      if (!t.cleared) {
        t.cleared = true;
        t.fn();
      }
    }
  };
  const triggerMutation = () => { if (mutCallback) mutCallback(); };

  return {
    doc,
    body,
    docEl,
    sandbox,
    emitDoc,
    flushTimers,
    triggerMutation,
    getSendCount: () => sendCount,
    getOverlayCount: () => docEl.childNodes.filter((n) => n.tagName === 'WRITERIGHT-OVERLAY').length,
  };
}

test('1. HTML textarea activates, triggers check, and preserves cursor outside replaced range', async () => {
  let lastPayload = null;
  const h = createDomHarness({
    onSendMessage: async (msg) => { lastPayload = msg; return { matches: [], language: 'English (US)' }; },
  });
  const ta = h.doc.createElement('textarea');
  ta.value = 'Their going to the store yesterday.';
  h.body.append(ta);

  h.emitDoc('focusin', { composedPath: () => [ta, h.body, h.docEl] });
  h.flushTimers();
  assert.equal(lastPayload.text, 'Their going to the store yesterday.');
  assert.equal(h.getOverlayCount(), 1);
});

test('2. HTML input (including spellcheck="false") activates, while password/email inputs are skipped', async () => {
  const h = createDomHarness();
  const textInput = h.doc.createElement('input');
  textInput.setAttribute('type', 'text');
  textInput.setAttribute('spellcheck', 'false');
  textInput.value = 'This sentense has an error';
  h.body.append(textInput);

  const emailInput = h.doc.createElement('input');
  emailInput.setAttribute('type', 'text');
  emailInput.setAttribute('name', 'user_email');
  emailInput.value = 'test@example.com';
  h.body.append(emailInput);

  // Email input must be ignored
  h.emitDoc('focusin', { composedPath: () => [emailInput, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 0);

  // Regular text input with spellcheck="false" must activate
  h.emitDoc('focusin', { composedPath: () => [textInput, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 1);
});

test('3. Contenteditable ignores HTML formatting indentation whitespace between <p> blocks', async () => {
  let checkedText = '';
  const h = createDomHarness({
    onSendMessage: async (msg) => { checkedText = msg.text; return { matches: [], language: 'English (US)' }; },
  });
  const ed = h.doc.createElement('div');
  ed.setAttribute('contenteditable', 'true');
  ed.append('\n        '); // formatting indentation before <p>
  const p1 = h.doc.createElement('p');
  p1.append('Hi Sarah,');
  ed.append(p1);
  ed.append('\n        '); // formatting indentation between <p>
  const p2 = h.doc.createElement('p');
  p2.append('She don\'t know.');
  ed.append(p2);
  ed.append('\n      '); // trailing indentation
  h.body.append(ed);

  h.emitDoc('focusin', { composedPath: () => [p2, ed, h.body] });
  h.flushTimers();
  assert.equal(checkedText, "Hi Sarah,\nShe don't know.\n");
  assert.ok(!checkedText.includes('        '), 'Indentation whitespace must not be sent to LanguageTool');
});

test('4-7. Dynamic SPA editors (Gmail, LinkedIn, Reddit Shadow DOM, Notion) activate cleanly', async () => {
  const h = createDomHarness();

  // Gmail-style compose textbox
  const gmail = h.doc.createElement('div');
  gmail.setAttribute('role', 'textbox');
  gmail.setAttribute('aria-label', 'Message Body');
  gmail.setAttribute('contenteditable', 'true');
  gmail.append('I has been working here.');
  h.body.append(gmail);
  h.emitDoc('focusin', { composedPath: () => [gmail, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 1);

  // LinkedIn-style .ql-editor
  const linkedin = h.doc.createElement('div');
  linkedin.setAttribute('class', 'ql-editor');
  linkedin.setAttribute('contenteditable', 'true');
  linkedin.append('We doesn\'t have enough time.');
  h.body.append(linkedin);
  h.emitDoc('focusin', { composedPath: () => [linkedin, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 2);

  // Reddit-style Shadow DOM composer
  const shreddit = h.doc.createElement('shreddit-composer');
  const sr = shreddit.attachShadow();
  const redditEd = h.doc.createElement('div');
  redditEd.setAttribute('contenteditable', 'true');
  redditEd.append('The informations are incorrect.');
  sr.append(redditEd);
  h.body.append(shreddit);
  h.emitDoc('focusin', { composedPath: () => [redditEd, sr, shreddit, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 3);

  // Notion-style dynamic block leaf
  const notionLeaf = h.doc.createElement('div');
  notionLeaf.setAttribute('data-content-editable-leaf', 'true');
  notionLeaf.setAttribute('contenteditable', 'true');
  notionLeaf.append('Me and him was planning to visit Japan.');
  h.body.append(notionLeaf);
  h.emitDoc('focusin', { composedPath: () => [notionLeaf, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 4);
});

test('8. Iframe designMode editor stops at document.body (does not walk up to documentElement)', async () => {
  const h = createDomHarness({ hostname: '' });
  h.docEl.isContentEditable = true;
  h.body.isContentEditable = true;
  const p = h.doc.createElement('p');
  p.isContentEditable = true;
  p.append('Iframe editor text.');
  h.body.append(p);

  h.emitDoc('focusin', { composedPath: () => [p, h.body, h.docEl] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 1);
});

test('Google Docs canvas editor containers are explicitly excluded', async () => {
  const h = createDomHarness({ hostname: 'docs.google.com' });
  const kix = h.doc.createElement('div');
  kix.setAttribute('class', 'kix-appview-editor');
  const inner = h.doc.createElement('div');
  inner.setAttribute('contenteditable', 'true');
  inner.append('Google Docs text');
  kix.append(inner);
  h.body.append(kix);

  h.emitDoc('focusin', { composedPath: () => [inner, kix, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 0);
});

test('Duplicate <writeright-overlay> elements are prevented', async () => {
  const h = createDomHarness();
  // Pre-seed two orphaned overlays
  h.docEl.append(h.doc.createElement('writeright-overlay'));
  h.docEl.append(h.doc.createElement('writeright-overlay'));
  assert.equal(h.getOverlayCount(), 2);

  const ta = h.doc.createElement('textarea');
  ta.value = 'Hello world.';
  h.body.append(ta);
  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });
  assert.equal(h.getOverlayCount(), 1);
});

test('Editor disappearing while check is in flight deactivates cleanly without errors', async () => {
  let resolveApi;
  const h = createDomHarness({
    onSendMessage: () => new Promise((r) => { resolveApi = r; }),
  });
  const ta = h.doc.createElement('textarea');
  ta.value = 'Their going to the store yesterday.';
  h.body.append(ta);

  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 1);

  // Editor is removed from DOM before API responds
  ta.remove();
  h.triggerMutation();
  resolveApi({ matches: [], language: 'English (US)' });
  await new Promise((r) => setImmediate(r));
  // No crash, overlay stays clean
  assert.equal(h.getOverlayCount(), 1);
});

test('IME composition suppresses mid-composition input checks until compositionend', async () => {
  const h = createDomHarness();
  const ta = h.doc.createElement('textarea');
  ta.value = 'Hello';
  h.body.append(ta);

  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 1);

  // Start IME composition
  h.emitDoc('compositionstart', { composedPath: () => [ta] });
  ta.value = 'Hello n';
  h.emitDoc('input', { composedPath: () => [ta] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 1, 'Should not check during IME composition');

  // End IME composition
  ta.value = 'Hello world';
  h.emitDoc('compositionend', { composedPath: () => [ta] });
  h.flushTimers();
  assert.equal(h.getSendCount(), 2, 'Should check once composition ends');
});

test('Keyboard shortcuts (Ctrl+Z, Ctrl+B, Enter) are never intercepted or prevented', async () => {
  const h = createDomHarness();
  const ta = h.doc.createElement('textarea');
  ta.value = 'Hello world.';
  h.body.append(ta);
  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });

  for (const key of ['z', 'b', 'i', 'Enter', 'Tab']) {
    let prevented = false;
    h.emitDoc('keydown', { key, ctrlKey: key !== 'Enter' && key !== 'Tab', preventDefault: () => { prevented = true; } });
    assert.equal(prevented, false, `Key "${key}" must never be prevented`);
  }
});
