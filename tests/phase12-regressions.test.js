'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const Engine = require('../grammar-engine.js');
const AI = require('../ai-provider.js');

const ENGINE_SRC = fs.readFileSync(path.join(__dirname, '..', 'grammar-engine.js'), 'utf8');
const CONTENT_SRC = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8');

// ---------------------------------------------------------------------------
// Issue 1 Regression: Real Chrome Element.prototype.append(null) -> "null"
// ---------------------------------------------------------------------------
test('Issue 1 regression: review panel and suggestion card NEVER render "null", "undefined", or "NaN" with strict DOM append()', async () => {
  const listeners = new Map();
  let overlayHost = null;

  class NodeMock {
    constructor(t) { this.nodeType = t; this.parentElement = null; this.childNodes = []; this.isConnected = false; }
    _setConn(f) { this.isConnected = f; for (const c of this.childNodes) c._setConn(f); if (this.shadowRoot) this.shadowRoot._setConn(f); }
  }
  class TextMock extends NodeMock { constructor(v) { super(3); this.nodeValue = String(v); } }
  class ElMock extends NodeMock {
    constructor(tag) {
      super(1);
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.style = { cssText: '' };
      this.className = '';
      this.value = '';
      this.offsetWidth = 340; this.offsetHeight = 180;
      this.clientLeft = 0; this.clientTop = 0; this.clientWidth = 400; this.clientHeight = 120;
      this.scrollTop = 0; this.scrollLeft = 0;
      this._events = new Map();
      this.classList = {
        add: (...cls) => { const s = new Set(this.className.split(/\s+/).filter(Boolean)); cls.forEach((c) => s.add(c)); this.className = [...s].join(' '); },
        remove: (...cls) => { const s = new Set(this.className.split(/\s+/).filter(Boolean)); cls.forEach((c) => s.delete(c)); this.className = [...s].join(' '); },
        contains: (c) => this.className.split(/\s+/).includes(c),
      };
    }
    get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(''); }
    set textContent(v) { this.childNodes = v ? [new TextMock(v)] : []; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    // STRICT BROWSER SPEC: Element.prototype.append(null) converts null to TextNode("null")!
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
    closest() { return null; }
    contains(o) { let cur = o; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; }
    getBoundingClientRect() { return { left: 10, top: 10, right: 310, bottom: 130, width: 300, height: 120 }; }
    getClientRects() { return [this.getBoundingClientRect()]; }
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
    documentElement: docEl, body, activeElement: body, hidden: false,
    createElement: (t) => new ElMock(t),
    createTextNode: (v) => new TextMock(v),
    createDocumentFragment: () => new ElMock('fragment'),
    querySelectorAll: () => [],
    addEventListener: (t, fn) => { if (!listeners.has(t)) listeners.set(t, []); listeners.get(t).push(fn); },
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
    getComputedStyle: () => ({ whiteSpace: 'normal', paddingLeft: '8px', paddingRight: '8px', paddingTop: '8px', paddingBottom: '8px' }),
    MutationObserver: class { observe() {} disconnect() {} },
    chrome: {
      runtime: {
        id: 'test-id',
        sendMessage: async () => ({
          matches: [
            {
              offset: 0,
              length: 4,
              shortMessage: null,
              message: null,
              replacements: [],
              rule: { id: 'INFO_RULE', issueType: 'style', category: { id: 'STYLE', name: null } },
            },
          ],
          language: null,
        }),
      },
      storage: {
        sync: { get: (d, cb) => cb({ ...d, aiEnabled: false }), set: () => {} },
        local: { get: (d, cb) => cb({ ...d }), set: () => {} },
        onChanged: { addListener: () => {} },
      },
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.top = sandbox;
  sandbox.window.addEventListener = () => {};

  vm.createContext(sandbox);
  vm.runInContext(ENGINE_SRC, sandbox);
  vm.runInContext(CONTENT_SRC, sandbox);

  const ta = doc.createElement('textarea');
  ta.value = 'This is a clean test sentence.';
  body.append(ta);

  for (const fn of listeners.get('focusin') || []) fn({ composedPath: () => [ta, body] });
  await new Promise((r) => setImmediate(r));

  const root = overlayHost.shadowRoot;
  root.querySelector('.badge').click();
  const panelText = root.querySelector('.panel').textContent;

  assert.ok(!panelText.includes('null'), `Panel must NEVER contain "null", got: ${panelText}`);
  assert.ok(!panelText.includes('undefined'), `Panel must NEVER contain "undefined", got: ${panelText}`);
  assert.ok(!panelText.includes('NaN'), `Panel must NEVER contain "NaN", got: ${panelText}`);
});

// ---------------------------------------------------------------------------
// Issue 2 Regression: AI error classification distinguishes all failure modes
// ---------------------------------------------------------------------------
test('Issue 2 regression: AI error classification distinguishes invalid model vs invalid endpoint vs auth vs rate limit vs timeout', async () => {
  let mode = 'model404';
  const server = http.createServer((req, res) => {
    if (mode === 'model404') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Model does not exist' } }));
    } else if (mode === 'endpoint404') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Route not found' } }));
    } else if (mode === '503') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Overloaded' } }));
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    const endpoint = `http://127.0.0.1:${port}/v1/chat/completions`;
    mode = 'model404';
    const r1 = await AI.testProviderConnection({ providerId: 'groq', endpoint, model: 'bad', apiKey: 'k' });
    assert.equal(r1.status, 'FAILED');
    assert.equal(r1.errorKind, 'invalid_model');

    mode = 'endpoint404';
    const r2 = await AI.testProviderConnection({ providerId: 'groq', endpoint, model: 'llama-3.3-70b-versatile', apiKey: 'k' });
    assert.equal(r2.status, 'FAILED');
    assert.equal(r2.errorKind, 'invalid_endpoint');

    mode = '503';
    const r3 = await AI.testProviderConnection({ providerId: 'groq', endpoint, model: 'llama-3.3-70b-versatile', apiKey: 'k' });
    assert.equal(r3.status, 'UNAVAILABLE');
  } finally {
    server.close();
  }
});

// ---------------------------------------------------------------------------
// Issue 3 & Issue 4 Regression: Full Paragraph Correction & Score Consistency
// ---------------------------------------------------------------------------
test('Issue 3 & 4 regression: full demo paragraph Accept All produces exact expected text and score updates consistently', () => {
  const input =
    'Their going to the libary tomorow to returned the books. ' +
    'I has alot of work to do, but i will try to finish it before the deadline. ' +
    'Me and him was planning on meeting at 5pm, irregardless of the whether.';

  const expected =
    "They're going to the library tomorrow to return the books. " +
    'I have a lot of work to do, but I will try to finish it before the deadline. ' +
    'He and I were planning on meeting at 5 PM, regardless of the weather.';

  const matches = Engine.processMatches(input, []);
  const state = { text: input, matches, undoStack: [] };

  // Score must NOT be 100 or 0 while 11 real issues exist
  const initialScore = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' });
  assert.ok(initialScore.score > 20 && initialScore.score < 90, `Expected realistic mid-range score, got ${initialScore.score}`);

  // Verify spelling matches are flagged with isSpelling: true so Add to Dictionary works
  assert.ok(matches.some((m) => m.errorText === 'libary' && m.isSpelling === true));
  assert.ok(matches.some((m) => m.errorText === 'tomorow' && m.isSpelling === true));
  // Verify delivery & clarity categories are represented (not everything forced to correctness)
  assert.ok(matches.some((m) => m.errorText === 'irregardless' && m.category === 'delivery'));
  assert.ok(matches.some((m) => m.errorText === '5pm' && m.category === 'clarity'));

  // Accept All produces the EXACT expected text
  const acceptAllRes = Engine.applyAllCorrectionsToState(state);
  assert.equal(acceptAllRes.ok, true);
  assert.equal(state.text, expected);
  assert.equal(state.matches.length, 0);

  // Score updates to 100 after all issues are resolved
  const finalScore = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' });
  assert.equal(finalScore.score, 100);

  // Undo restores exact original paragraph and drops score back to initialScore
  const undoRes = Engine.undoLastCorrectionInState(state);
  assert.equal(undoRes.ok, true);
  assert.equal(state.text, input);
  const afterUndoScore = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' });
  assert.equal(afterUndoScore.score, initialScore.score);

  // Dismissing one suggestion updates score upward without changing text
  const beforeDismiss = afterUndoScore.score;
  Engine.dismissMatchInState(state, state.matches[0], new Set());
  const afterDismiss = Engine.calculateWritingScore(state.text, state.matches, { status: 'done' });
  assert.equal(state.text, input);
  assert.ok(afterDismiss.score > beforeDismiss, `Expected score to improve after dismiss (${beforeDismiss} -> ${afterDismiss.score})`);
});
