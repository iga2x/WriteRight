'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ENGINE_SRC = fs.readFileSync(path.join(__dirname, '..', 'grammar-engine.js'), 'utf8');
const CONTENT_SRC = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');

function createUiHarness({ width = 1280, height = 720, theme = 'auto', sendResult } = {}) {
  const listeners = new Map();
  let storageChangeCb = null;
  let overlayHost = null;

  class NodeMock {
    constructor(t) { this.nodeType = t; this.parentElement = null; this.childNodes = []; this.isConnected = false; }
    remove() {
      if (!this.parentElement) return;
      const i = this.parentElement.childNodes.indexOf(this);
      if (i >= 0) this.parentElement.childNodes.splice(i, 1);
      this.parentElement = null;
      this._setConn(false);
    }
    _setConn(f) {
      this.isConnected = f;
      for (const c of this.childNodes) c._setConn(f);
      if (this.shadowRoot) this.shadowRoot._setConn(f);
    }
  }

  class TextMock extends NodeMock {
    constructor(v) { super(3); this.nodeValue = String(v); }
  }

  class ElMock extends NodeMock {
    constructor(tag) {
      super(1);
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.style = { cssText: '' };
      this.className = '';
      this.value = '';
      this.offsetWidth = 340;
      this.offsetHeight = 180;
      this.clientLeft = 0;
      this.clientTop = 0;
      this.clientWidth = 400;
      this.clientHeight = 120;
      this.scrollTop = 0;
      this.scrollLeft = 0;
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
    get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(''); }
    set textContent(v) {
      this.childNodes = v ? [new TextMock(v)] : [];
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    append(...nodes) {
      for (const n of nodes) {
        if (n == null) continue;
        const c = typeof n === 'string' ? new TextMock(n) : n;
        if (c.tagName === 'WRITERIGHT-OVERLAY') overlayHost = c;
        c.parentElement = this;
        c._setConn(this.isConnected);
        this.childNodes.push(c);
      }
    }
    attachShadow() { this.shadowRoot = new ElMock('shadow-root'); return this.shadowRoot; }
    addEventListener(t, fn) { if (!this._events.has(t)) this._events.set(t, []); this._events.get(t).push(fn); }
    click() { for (const fn of this._events.get('click') || []) fn({ preventDefault() {} }); }
    closest() { return null; }
    contains(o) { let cur = o; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; }
    getBoundingClientRect() { return { left: 10, top: 10, right: 310, bottom: 130, width: 300, height: 120 }; }
    getClientRects() { return [{ left: width - 40, top: height - 30, right: width - 10, bottom: height - 10, width: 30, height: 20 }]; }
    querySelector(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 1) {
            if (cls && c.classList.contains(cls)) return c;
            const f = walk(c);
            if (f) return f;
          }
        }
        return null;
      };
      return walk(this);
    }
  }

  const docEl = new ElMock('html');
  docEl.isConnected = true;
  const body = new ElMock('body');
  docEl.append(body);

  const doc = {
    documentElement: docEl,
    body,
    activeElement: body,
    hidden: false,
    createElement: (t) => new ElMock(t),
    createTextNode: (v) => new TextMock(v),
    createDocumentFragment: () => new ElMock('fragment'),
    querySelectorAll: () => [],
    addEventListener: (t, fn) => { if (!listeners.has(t)) listeners.set(t, []); listeners.get(t).push(fn); },
  };

  const timers = [];
  const sandbox = {
    console,
    setTimeout: (fn, ms) => { const id = timers.length + 1; timers.push({ id, fn, ms, cleared: false }); return id; },
    clearTimeout: (id) => { const t = timers.find((x) => x.id === id); if (t) t.cleared = true; },
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: (fn) => fn(),
    innerWidth: width,
    innerHeight: height,
    document: doc,
    location: { hostname: 'example.com' },
    getComputedStyle: () => ({ whiteSpace: 'normal', paddingLeft: '8px', paddingRight: '8px', paddingTop: '8px', paddingBottom: '8px' }),
    MutationObserver: class { observe() {} disconnect() {} },
    chrome: {
      runtime: {
        id: 'test-id',
        sendMessage: async () => (sendResult ? sendResult() : { matches: [], language: 'English (US)' }),
      },
      storage: {
        sync: { get: (d, cb) => cb({ ...d, theme }), set: () => {} },
        local: { get: (d, cb) => cb({ ...d }), set: () => {} },
        onChanged: { addListener: (cb) => { storageChangeCb = cb; } },
      },
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.top = sandbox;
  sandbox.window.addEventListener = (t, fn) => { if (!listeners.has('win:' + t)) listeners.set('win:' + t, []); listeners.get('win:' + t).push(fn); };

  vm.createContext(sandbox);
  vm.runInContext(ENGINE_SRC, sandbox);
  vm.runInContext(CONTENT_SRC, sandbox);

  const emitDoc = (t, ev) => { for (const fn of listeners.get(t) || []) fn(ev); };
  const flushTimers = () => { for (const t of [...timers]) { if (!t.cleared) { t.cleared = true; t.fn(); } } };

  return {
    doc,
    body,
    sandbox,
    emitDoc,
    flushTimers,
    triggerThemeChange: (newTheme) => storageChangeCb && storageChangeCb({ theme: { newValue: newTheme } }, 'sync'),
    getOverlay: () => overlayHost,
    resize: (w, h) => {
      sandbox.innerWidth = w;
      sandbox.innerHeight = h;
      for (const fn of listeners.get('win:resize') || []) fn();
    },
  };
}

test('Review panel stays clamped inside viewport across 5 browser window sizes (1920x1080 down to 320x420)', async () => {
  const sizes = [
    [1920, 1080],
    [1280, 720],
    [768, 600],
    [375, 667],
    [320, 420],
  ];

  const h = createUiHarness({ width: 1280, height: 720 });
  const ta = h.doc.createElement('textarea');
  ta.value = "She don't know what happened.";
  h.body.append(ta);

  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });
  h.flushTimers();
  await new Promise((r) => setImmediate(r));

  const root = h.getOverlay().shadowRoot;
  const badge = root.querySelector('.badge');
  const panel = root.querySelector('.panel');

  // Verify ARIA attributes
  assert.equal(badge.getAttribute('role'), 'button');
  assert.equal(panel.getAttribute('role'), 'complementary');

  // Open panel via badge click
  badge.click();
  assert.equal(panel.classList.contains('hidden'), false);
  assert.equal(badge.getAttribute('aria-expanded'), 'true');

  for (const [w, vh] of sizes) {
    h.resize(w, vh);
    const panelWidth = parseFloat(panel.style.width);
    const panelRight = parseFloat(panel.style.right);
    const panelTop = parseFloat(panel.style.top);
    const panelMaxH = parseFloat(panel.style.maxHeight);

    assert.ok(panelWidth + panelRight * 2 <= w + 0.5, `Panel overflows width at ${w}x${vh}: w=${panelWidth}, r=${panelRight}`);
    assert.ok(panelTop + panelMaxH <= vh + 0.5, `Panel overflows height at ${w}x${vh}: top=${panelTop}, maxH=${panelMaxH}`);
    assert.ok(panelWidth >= 240, `Panel too narrow at ${w}x${vh}`);
  }
});

test('Dark and light theme switching updates Shadow DOM root theme class live', () => {
  const h = createUiHarness({ theme: 'light' });
  const ta = h.doc.createElement('textarea');
  ta.value = 'Hello world.';
  h.body.append(ta);
  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });

  const wrap = h.getOverlay().shadowRoot.querySelector('.wr-root');
  assert.equal(wrap.classList.contains('theme-light'), true);

  h.triggerThemeChange('dark');
  assert.equal(wrap.classList.contains('theme-dark'), true);
  assert.equal(wrap.classList.contains('theme-light'), false);

  h.triggerThemeChange('auto');
  assert.equal(wrap.classList.contains('theme-dark'), false);
  assert.equal(wrap.classList.contains('theme-light'), false);
});

test('Review panel displays clear error indicator with Retry button on API failure', async () => {
  const h = createUiHarness({
    sendResult: () => ({ error: 'Could not reach the grammar server.' }),
  });
  const ta = h.doc.createElement('textarea');
  ta.value = "She don't know.";
  h.body.append(ta);

  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });
  h.flushTimers();
  await new Promise((r) => setImmediate(r));

  const root = h.getOverlay().shadowRoot;
  root.querySelector('.badge').click();
  const panel = root.querySelector('.panel');
  const errBanner = panel.querySelector('.p-status');
  assert.ok(errBanner, 'Expected error status banner in panel');
  assert.equal(errBanner.classList.contains('error'), true);
  assert.ok(errBanner.textContent.includes('Could not reach the grammar server.'));
  assert.ok(panel.querySelector('.p-retry'), 'Expected Retry button in error banner');
});

test('Keyboard navigation: Alt+Shift+W toggles review panel and Escape closes it', () => {
  const h = createUiHarness();
  const ta = h.doc.createElement('textarea');
  ta.value = 'Hello world.';
  h.body.append(ta);
  h.emitDoc('focusin', { composedPath: () => [ta, h.body] });

  const panel = h.getOverlay().shadowRoot.querySelector('.panel');
  assert.equal(panel.classList.contains('hidden'), true);

  // Alt+Shift+W opens panel
  let prevented = false;
  h.emitDoc('keydown', { key: 'W', altKey: true, shiftKey: true, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(panel.classList.contains('hidden'), false);

  // Escape closes panel
  h.emitDoc('keydown', { key: 'Escape', preventDefault: () => {} });
  assert.equal(panel.classList.contains('hidden'), true);
});
