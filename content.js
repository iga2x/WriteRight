// WriteRight — content script
// Detects editable fields, sends their text for checking, draws underlines,
// and shows Grammarly-style suggestion cards, a status badge and a review panel.
(() => {
  'use strict';
  if (window.__writeRightLoaded) return;
  window.__writeRightLoaded = true;

  // ------------------------------------------------------------------ config
  const MAX_CHARS = 20000;
  const CHECK_DELAY = 900;
  const CATS = {
    correctness: { label: 'Correctness', color: '#e5484d' },
    clarity: { label: 'Clarity', color: '#2f80ed' },
    engagement: { label: 'Engagement', color: '#16a34a' },
    delivery: { label: 'Delivery', color: '#8b5cf6' },
  };
  const CAT_ORDER = ['correctness', 'clarity', 'engagement', 'delivery'];
  const WEIGHT = { correctness: 4, clarity: 2, engagement: 1, delivery: 1 };
  const DEFAULTS = { enabled: true, disabledSites: [], dictionary: [], language: 'auto', picky: false, theme: 'auto', grammarProvider: 'builtin', aiEnabled: false, aiProvider: 'ollama' };
  const AI_ACTION_LIST = [
    ['rewrite', 'Rewrite sentence'],
    ['clarity', 'Improve clarity'],
    ['tone_professional', 'Professional tone'],
    ['tone_casual', 'Casual tone'],
    ['tone_formal', 'Formal tone'],
    ['shorten', 'Shorten text'],
    ['expand', 'Expand text'],
    ['explain', 'Explain grammar mistakes'],
    ['alternatives', 'Suggest alternatives'],
    ['structure', 'Improve paragraph structure'],
  ];

  let settings = { ...DEFAULTS };
  let dictionaryEntries = [];
  const DictEngine = globalThis.WriteRightDictionary || null;
  const states = new WeakMap();
  const ignored = new Set();
  let active = null; // state of the field currently being assisted
  let rendered = []; // [{ m, rects }]
  let shown = null; // { id, pinned }
  let hl = null; // match id highlighted from the panel
  let idSeq = 0;
  let rafPending = false;

  // ----------------------------------------------------------------- helpers
  function appendChildren(el, ...kids) {
    for (const k of kids.flat(Infinity)) {
      if (k == null || k === false) continue;
      if (typeof k === 'number' && Number.isNaN(k)) continue;
      if (k.nodeType) {
        el.append(k);
        continue;
      }
      const s = String(k);
      if (s === 'null' || s === 'undefined' || s === 'NaN') continue;
      el.append(s);
    }
  }

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    appendChildren(el, ...kids);
    return el;
  }

  const alive = () => {
    try { return !!chrome.runtime?.id; } catch { return false; }
  };
  const siteHost = () => {
    if (location.hostname) return location.hostname;
    try { return window.top.location.hostname || ''; } catch { return ''; }
  };
  const siteDisabled = () => (settings.disabledSites || []).includes(siteHost());
  const isOn = () => settings.enabled && !siteDisabled();
  const visibleText = (t) => {
    if (t == null) return '';
    const s = String(t);
    return s.trim() === '' ? s.replace(/ /g, '·').replace(/\n/g, '↵') || '∅' : s;
  };

  function deepActiveElement() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  // ------------------------------------------------------- field eligibility
  const EXCLUDE_SEL =
    '[data-gramm="false"],[data-writeright="off"],.CodeMirror,.cm-editor,.monaco-editor,.ace_editor,.docs-texteventtarget-iframe,.kix-appview-editor,.kix-canvas-tile-content';
  const INPUT_SKIP = /user|email|login|search|url|code|zip|postal|phone|tel|captcha|otp|pass/i;

  function isEligibleTextField(el) {
    if (el.readOnly || el.disabled) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName !== 'INPUT') return false;
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (type !== 'text') return false;
    const hint = `${el.name} ${el.id} ${el.getAttribute('autocomplete') || ''} ${el.placeholder || ''}`;
    return !INPUT_SKIP.test(hint);
  }

  const Adapters = globalThis.WriteRightAdapters;
  let lastUnsupported = null; // { kind, reason } when user focuses an unsupported editor

  function classifyField(t) {
    if (Adapters) return Adapters.classifyElement(t, ui.host);
    const el = resolveFieldLegacy(t);
    return el ? { supported: true, kind: el.tagName === 'TEXTAREA' ? 'textarea' : el.tagName === 'INPUT' ? 'input' : 'contenteditable', root: el, minChars: 3 } : { supported: false, kind: 'none', reason: '' };
  }

  function resolveFieldLegacy(t) {
    if (!t || t.nodeType !== 1) return null;
    if (ui.host && t === ui.host) return null;
    if (t.closest && t.closest(EXCLUDE_SEL)) return null;
    if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT') return isEligibleTextField(t) ? t : null;
    if (t.isContentEditable) {
      let n = t;
      while (
        n !== document.body &&
        n.parentElement &&
        n.parentElement !== document.documentElement &&
        n.parentElement.isContentEditable
      ) {
        n = n.parentElement;
      }
      return n;
    }
    return null;
  }

  function resolveField(t) {
    const info = classifyField(t);
    if (info.supported && info.root) {
      lastUnsupported = null;
      return info.root;
    }
    if (info.kind === 'unsupported') {
      lastUnsupported = { kind: info.kind, reason: info.reason || 'Unsupported editor.' };
    }
    return null;
  }

  // ---------------------------------------------------------------- adapters
  const MIRROR_PROPS = [
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'fontFamily',
    'fontFeatureSettings', 'fontKerning', 'fontVariantLigatures', 'lineHeight',
    'textAlign', 'textTransform', 'textIndent', 'textRendering',
    'letterSpacing', 'wordSpacing', 'tabSize', 'wordBreak', 'direction',
  ];

  // <textarea> and <input>: measure text positions with an invisible mirror element
  class TextAdapter {
    constructor(el) {
      this.el = el;
      this.single = el.tagName === 'INPUT';
    }
    getText() {
      return this.el.value;
    }
    clip() {
      const el = this.el;
      const r = el.getBoundingClientRect();
      const left = r.left + el.clientLeft;
      const top = r.top + el.clientTop;
      return { left, top, right: left + el.clientWidth, bottom: top + el.clientHeight };
    }
    measure(matches) {
      if (!matches.length) return [];
      const el = this.el;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const m = ui.mirror;
      const st = m.style;
      st.cssText = '';
      for (const p of MIRROR_PROPS) st[p] = cs[p];
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const innerH = Math.max(0, el.clientHeight - padY);
      Object.assign(st, {
        position: 'fixed',
        left: r.left + 'px',
        top: r.top + 'px',
        margin: '0',
        visibility: 'hidden',
        overflow: 'hidden',
        boxSizing: 'content-box',
        borderColor: 'transparent',
        width: Math.max(0, el.clientWidth - padX) + 'px',
        height: innerH + 'px',
        display: 'block',
      });
      if (this.single) {
        st.whiteSpace = 'pre';
        st.overflowWrap = 'normal';
        st.lineHeight = innerH + 'px';
      } else {
        st.whiteSpace = 'pre-wrap';
        st.overflowWrap = 'break-word';
      }

      const text = el.value;
      m.textContent = '';
      let pos = 0;
      const spans = [];
      for (const mt of matches) {
        if (mt.offset < pos || mt.offset + mt.length > text.length) {
          spans.push(null);
          continue;
        }
        if (mt.offset > pos) m.append(text.slice(pos, mt.offset));
        const s = document.createElement('span');
        s.textContent = text.slice(mt.offset, mt.offset + mt.length);
        m.append(s);
        spans.push(s);
        pos = mt.offset + mt.length;
      }
      m.append(text.slice(pos) + ' ');
      m.scrollTop = el.scrollTop;
      m.scrollLeft = el.scrollLeft;
      const out = spans.map((s) => (s ? Array.from(s.getClientRects()) : []));
      m.textContent = '';
      return out;
    }
    replace(start, end, text) {
      const el = this.el;
      const before = el.value;
      const expected = before.slice(0, start) + text + before.slice(end);
      const prevSelStart = el.selectionStart;
      const prevSelEnd = el.selectionEnd;
      const prevDir = el.selectionDirection || 'none';
      const delta = text.length - (end - start);

      el.focus();
      el.setSelectionRange(start, end);
      let ok = false;
      try {
        ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
      } catch { ok = false; }
      if ((!ok || el.value !== expected) && el.value === before) {
        el.setRangeText(text, start, end, 'end');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (el.value === before) return false;

      // Preserve prior cursor/selection when it was outside the replaced range
      if (typeof prevSelStart === 'number' && typeof prevSelEnd === 'number') {
        const maxLen = el.value.length;
        if (prevSelEnd <= start) {
          el.setSelectionRange(Math.min(prevSelStart, maxLen), Math.min(prevSelEnd, maxLen), prevDir);
        } else if (prevSelStart >= end) {
          el.setSelectionRange(
            Math.max(0, Math.min(prevSelStart + delta, maxLen)),
            Math.max(0, Math.min(prevSelEnd + delta, maxLen)),
            prevDir
          );
        } else {
          const caret = Math.min(start + text.length, maxLen);
          el.setSelectionRange(caret, caret);
        }
      }
      return true;
    }
  }

  // contenteditable: map plain-text offsets to DOM text nodes
  const BLOCK_RE = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE|TR|UL|OL|SECTION|ARTICLE|HEADER|FOOTER|TABLE|FIGURE|DD|DT)$/;
  const SKIP_RE = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|IMG|VIDEO|AUDIO|CANVAS|IFRAME)$/;

  class EditableAdapter {
    constructor(el) {
      this.el = el;
      this.segs = [];
    }
    build() {
      const segs = [];
      let text = '';
      const isPreformatted = (el) => {
        if (!el || el.nodeType !== 1) return false;
        try {
          const ws = getComputedStyle(el).whiteSpace || '';
          return ws === 'pre' || ws === 'pre-wrap' || ws === 'break-spaces';
        } catch {
          return false;
        }
      };
      const isBlockEl = (n) => n && n.nodeType === 1 && BLOCK_RE.test(n.tagName.toUpperCase());
      const isFormattingWhitespace = (textNode) => {
        const val = textNode.nodeValue;
        if (!val || /\S/.test(val)) return false;
        if (isPreformatted(textNode.parentElement)) return false;
        // Skip HTML indentation / inter-block whitespace nodes (e.g. "\n        " between <p> tags)
        const prev = textNode.previousSibling;
        const next = textNode.nextSibling;
        const atBoundary = !prev || !next;
        const adjacentBlock = isBlockEl(prev) || isBlockEl(next);
        if (adjacentBlock || (atBoundary && /[\r\n]/.test(val))) return true;
        return false;
      };
      const walk = (node) => {
        for (let c = node.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3) {
            if (isFormattingWhitespace(c)) continue;
            segs.push({ node: c, start: text.length, len: c.nodeValue.length });
            text += c.nodeValue;
          } else if (c.nodeType === 1) {
            const tag = c.tagName.toUpperCase();
            if (tag === 'BR') { text += '\n'; continue; }
            if (SKIP_RE.test(tag)) continue;
            if (c.getAttribute('contenteditable') === 'false') {
              if (!text.endsWith('\n')) text += '\n';
              continue;
            }
            const block = BLOCK_RE.test(tag);
            if (block && text.length && !text.endsWith('\n')) text += '\n';
            walk(c);
            if (block && text.length && !text.endsWith('\n')) text += '\n';
          }
        }
      };
      walk(this.el);
      this.segs = segs;
      return text.replace(/\u00a0/g, ' ');
    }
    getText() {
      return this.build();
    }
    locate(offset, isEnd) {
      for (const s of this.segs) {
        if (isEnd ? offset > s.start && offset <= s.start + s.len : offset >= s.start && offset < s.start + s.len) {
          return { node: s.node, offset: offset - s.start };
        }
      }
      return null;
    }
    range(start, end) {
      const a = this.locate(start, false);
      const b = this.locate(end, true);
      if (!a || !b) return null;
      const r = document.createRange();
      try {
        r.setStart(a.node, a.offset);
        r.setEnd(b.node, b.offset);
      } catch { return null; }
      return r;
    }
    clip() {
      const r = this.el.getBoundingClientRect();
      return {
        left: Math.max(r.left, 0),
        top: Math.max(r.top, 0),
        right: Math.min(r.right, innerWidth),
        bottom: Math.min(r.bottom, innerHeight),
      };
    }
    measure(matches) {
      this.build();
      return matches.map((m) => {
        const r = this.range(m.offset, m.offset + m.length);
        return r ? Array.from(r.getClientRects()) : [];
      });
    }
    replace(start, end, text) {
      const before = this.build();
      const range = this.range(start, end);
      if (!range) return false;
      this.el.focus();
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      let ok = false;
      try {
        ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
      } catch { ok = false; }
      if (!ok) {
        // Preserve parent inline formatting when editing inside a single DOM text node
        if (range.startContainer === range.endContainer && range.startContainer.nodeType === 3) {
          range.startContainer.replaceData(range.startOffset, range.endOffset - range.startOffset, text);
        } else {
          range.deleteContents();
          if (text) range.insertNode(document.createTextNode(text));
        }
        this.el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: text }));
      }
      return this.build() !== before;
    }
  }

  // ------------------------------------------------------------------- state
  function getState(el) {
    let s = states.get(el);
    if (!s) {
      const info = classifyField(el);
      const adapter = Adapters
        ? Adapters.createEditorAdapter(el, info, { getMirror: () => ui.mirror })
        : (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' ? new TextAdapter(el) : new EditableAdapter(el));
      s = {
        el,
        adapter,
        kind: info.kind || 'textarea',
        minChars: typeof info.minChars === 'number' ? info.minChars : 3,
        text: '',
        matches: [],
        undoStack: [],
        ai: { status: 'idle', actionId: 'rewrite', target: null, result: null, error: '', copyStatus: '' },
        lastCheckedKey: '',
        status: 'idle',
        error: '',
        language: '',
        seq: 0,
        timer: 0,
      };
      states.set(el, s);
    }
    return s;
  }

  // Keep match offsets valid while the user types (before the next check returns)
  function shiftMatches(matches, oldT, newT) {
    if (Engine) return Engine.shiftMatches(matches, oldT, newT);
    if (oldT === newT) return matches;
    const min = Math.min(oldT.length, newT.length);
    let p = 0;
    while (p < min && oldT.charCodeAt(p) === newT.charCodeAt(p)) p++;
    let s = 0;
    while (s < min - p && oldT.charCodeAt(oldT.length - 1 - s) === newT.charCodeAt(newT.length - 1 - s)) s++;
    const oldEnd = oldT.length - s;
    const delta = newT.length - oldT.length;
    return matches
      .filter((m) => m.offset + m.length <= p || m.offset >= oldEnd)
      .map((m) => {
        const nextOffset = m.offset >= oldEnd && delta ? m.offset + delta : m.offset;
        return { ...m, offset: nextOffset, start: nextOffset, end: nextOffset + m.length };
      });
  }

  function refresh(s, { schedule = true, clearUndoOnUserEdit = true } = {}) {
    const t = s.adapter.getText();
    if (t === s.text) return false;
    s.matches = shiftMatches(s.matches, s.text, t);
    s.text = t;
    if (clearUndoOnUserEdit && s.undoStack && s.undoStack.length) {
      const top = s.undoStack[s.undoStack.length - 1];
      if (!top || top.afterText !== t) s.undoStack = [];
    }
    // Invalidate stale AI preview if user manually edited the target range
    if (s.ai && s.ai.status === 'ready' && s.ai.target) {
      const { start, end, text: expectedOrig } = s.ai.target;
      if (t.slice(start, end) !== expectedOrig) {
        s.ai = { status: 'idle', actionId: s.ai.actionId, target: null, result: null, error: '' };
      }
    }
    if (schedule) scheduleCheck(s);
    return true;
  }

  function scheduleCheck(s, delay = CHECK_DELAY) {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => runCheck(s), delay);
  }

  const Engine = globalThis.WriteRightEngine;

  function categorize(raw) {
    if (Engine) return Engine.categorizeMatch(raw);
    const type = (raw.rule && raw.rule.issueType) || '';
    const cat = (raw.rule && raw.rule.category && raw.rule.category.id) || '';
    if (type === 'misspelling' || cat === 'TYPOS') return 'correctness';
    if (['REDUNDANCY', 'PLAIN_ENGLISH', 'WORDINESS'].includes(cat)) return 'clarity';
    if (['STYLE', 'REPETITIONS_STYLE', 'CREATIVE_WRITING'].includes(cat) || type === 'style') return 'engagement';
    if (['COLLOQUIALISMS', 'NONSTANDARD_PHRASES', 'FORMALITY', 'TONE', 'REGISTER'].includes(cat)) return 'delivery';
    return 'correctness';
  }

  function normalize(raw, text) {
    if (Engine) return Engine.normalizeRawMatch(raw, text, () => ++idSeq);
    const rule = raw.rule || {};
    return {
      id: ++idSeq,
      offset: raw.offset,
      length: raw.length,
      errorText: text.slice(raw.offset, raw.offset + raw.length),
      message: raw.message || '',
      title: raw.shortMessage || (rule.category && rule.category.name) || 'Suggestion',
      replacements: (raw.replacements || [])
        .map((r) => (r && typeof r.value === 'string' ? r.value : null))
        .filter((v) => v !== null && v !== 'null')
        .slice(0, 5),
      category: categorize(raw),
      ruleId: rule.id || '',
      isSpelling: rule.issueType === 'misspelling',
      scope: 'word',
    };
  }

  const ignoreKey = (m) => m.ruleId + '|' + m.errorText;
  function getCombinedDictSet() {
    const words = [
      ...(settings.dictionary || []),
      ...(DictEngine ? DictEngine.extractWordList(dictionaryEntries) : []),
    ];
    return new Set(words.map((w) => String(w).toLowerCase()));
  }
  function filterMatches(list) {
    const dict = getCombinedDictSet();
    return list.filter((m) => !ignored.has(ignoreKey(m)) && !(m.isSpelling && dict.has(m.errorText.toLowerCase())));
  }

  async function runCheck(s) {
    if (!alive()) return teardown();
    if (!isOn() || !s.el.isConnected) return;
    const text = s.adapter.getText();
    s.text = text;
    const checkKey = `${settings.language}|${settings.picky ? 1 : 0}|${text}`;
    if (s.status === 'done' && s.lastCheckedKey === checkKey) {
      return; // unchanged content & settings — skip redundant API call
    }
    const seq = ++s.seq;
    const minChars = typeof s.minChars === 'number' ? s.minChars : 3;
    if (!text || text.trim().length < minChars) {
      s.matches = [];
      s.lastCheckedKey = checkKey;
      s.partial = false;
      s.status = 'idle';
      s.error = '';
      scheduleRender();
      return;
    }
    const partial = text.length > MAX_CHARS;
    const checkedText = partial ? text.slice(0, MAX_CHARS) : text;
    s.partial = partial;
    s.status = 'checking';
    scheduleRender();
    let res;
    try {
      res = await chrome.runtime.sendMessage({
        type: 'check',
        text: checkedText,
        language: settings.language,
        picky: settings.picky,
      });
    } catch (e) {
      if (!alive()) return teardown();
      res = { error: 'Extension unavailable. Reload the page.' };
    }
    if (seq !== s.seq) return; // a newer check superseded this one
    if (!s.el.isConnected) {
      if (active === s) deactivate();
      return;
    }
    if (res && res.aborted) return;
    if (!res || res.error) {
      s.status = 'error';
      const rawErr = res && res.error;
      s.error = typeof rawErr === 'string' && rawErr && rawErr !== 'null' ? rawErr : 'Unknown error';
      scheduleRender();
      if (/rate limit/i.test(s.error)) scheduleCheck(s, (res && res.retryAfterMs) || 15000);
      return;
    }
    const rawMatches = Array.isArray(res.matches) ? res.matches : [];
    let matches;
    if (Engine) {
      matches = Engine.processMatches(checkedText, rawMatches, {
        idGenerator: () => ++idSeq,
        personalDictionary: settings.dictionary,
        dictionaryEntries,
      });
    } else {
      matches = rawMatches
        .map((raw) => normalize(raw, checkedText))
        .filter(Boolean)
        .sort((a, b) => a.offset - b.offset || b.length - a.length);
      let lastEnd = -1;
      matches = matches.filter((m) => (m.offset >= lastEnd ? ((lastEnd = m.offset + m.length), true) : false));
    }
    matches = filterMatches(matches);
    const cur = s.adapter.getText();
    if (cur !== text) matches = shiftMatches(matches, text, cur);
    s.text = cur;
    s.matches = matches;
    s.lastCheckedKey = cur === text ? checkKey : '';
    s.language = typeof res.language === 'string' && res.language !== 'null' ? res.language : '';
    s.partial = partial;
    s.status = 'done';
    s.error = '';
    if (shown && !matches.some((m) => m.id === shown.id)) hideCard();
    scheduleRender();
  }

  // ---------------------------------------------------------------------- UI
  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  .wr-root {
    --wr-brand: #15c39a; --wr-brand-hover: #11a985; --wr-brand-text: #0f8f6f;
    --wr-surface: #ffffff; --wr-surface-2: #f4f6f8; --wr-surface-hover: #eef1f4;
    --wr-text: #1f2328; --wr-text-2: #374151; --wr-muted: #6b7280;
    --wr-border: #e8ecef; --wr-border-2: #d8dee4; --wr-ring-track: #eef0f2;
    --wr-shadow: 0 12px 32px rgba(17,24,39,.18), 0 0 0 1px rgba(17,24,39,.07);
    --wr-shadow-lg: 0 18px 48px rgba(17,24,39,.22), 0 0 0 1px rgba(17,24,39,.07);
    --wr-err-bg: #fef2f2; --wr-err-border: #fecaca; --wr-err-text: #b91c1c;
    --wr-load-bg: #ecfdf5; --wr-load-border: #a7f3d0; --wr-load-text: #065f46;
  }
  @media (prefers-color-scheme: dark) {
    .wr-root:not(.theme-light) {
      --wr-brand-text: #34d9b2;
      --wr-surface: #1a1f26; --wr-surface-2: #242b35; --wr-surface-hover: #2d3643;
      --wr-text: #eef1f5; --wr-text-2: #d0d7e2; --wr-muted: #9aa4b2;
      --wr-border: #2a3340; --wr-border-2: #384354; --wr-ring-track: #2a3340;
      --wr-shadow: 0 12px 32px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.08);
      --wr-shadow-lg: 0 18px 48px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.08);
      --wr-err-bg: rgba(229,72,77,.14); --wr-err-border: rgba(229,72,77,.35); --wr-err-text: #fca5a5;
      --wr-load-bg: rgba(21,195,154,.14); --wr-load-border: rgba(21,195,154,.35); --wr-load-text: #6ee7b7;
    }
  }
  .wr-root.theme-dark {
    --wr-brand-text: #34d9b2;
    --wr-surface: #1a1f26; --wr-surface-2: #242b35; --wr-surface-hover: #2d3643;
    --wr-text: #eef1f5; --wr-text-2: #d0d7e2; --wr-muted: #9aa4b2;
    --wr-border: #2a3340; --wr-border-2: #384354; --wr-ring-track: #2a3340;
    --wr-shadow: 0 12px 32px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.08);
    --wr-shadow-lg: 0 18px 48px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.08);
    --wr-err-bg: rgba(229,72,77,.14); --wr-err-border: rgba(229,72,77,.35); --wr-err-text: #fca5a5;
    --wr-load-bg: rgba(21,195,154,.14); --wr-load-border: rgba(21,195,154,.35); --wr-load-text: #6ee7b7;
  }

  .hidden { display: none !important; }
  button:focus-visible, .badge:focus-visible { outline: 2px solid var(--wr-brand); outline-offset: 2px; }
  .ul { position: fixed; pointer-events: none; border-bottom: 2px solid var(--c); border-radius: 2px 2px 0 0; transition: background-color .12s; }
  .ul.active { background: var(--bg); }
  .correctness { --c: #e5484d; --bg: rgba(229,72,77,.18); }
  .clarity { --c: #2f80ed; --bg: rgba(47,128,237,.18); }
  .engagement { --c: #16a34a; --bg: rgba(22,163,74,.18); }
  .delivery { --c: #8b5cf6; --bg: rgba(139,92,246,.18); }

  .badge { position: fixed; width: 24px; height: 24px; border-radius: 50%; pointer-events: auto; cursor: pointer;
    display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; line-height: 1;
    color: #fff; background: var(--wr-brand); box-shadow: 0 2px 6px rgba(0,0,0,.28); transition: transform .15s; user-select: none; }
  .badge:hover { transform: scale(1.12); }
  .badge.ok { background: var(--wr-brand); font-size: 13px; }
  .badge.idle { background: #64748b; font-size: 11px; }
  .badge.partial { background: #f5a524; font-size: 13px; }
  .badge.count { background: var(--c); }
  .badge.error { background: #e5484d; }
  .badge.checking { background: #0f8f6f; }
  .p-sec-h { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em;
    color: var(--wr-muted); padding: 6px 4px 4px; margin-top: 2px; }
  .badge.checking::after { content: ""; position: absolute; inset: -4px; border-radius: 50%;
    border: 2px solid transparent; border-top-color: var(--wr-brand); border-right-color: var(--wr-brand); animation: spin .7s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pop { from { opacity: 0; transform: translateY(4px) scale(.98); } to { opacity: 1; transform: none; } }

  .card { position: fixed; width: min(340px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow-y: auto;
    background: var(--wr-surface); color: var(--wr-text); border-radius: 12px;
    box-shadow: var(--wr-shadow); pointer-events: auto;
    padding: 14px 16px 10px; font-size: 14px; line-height: 1.5; animation: pop .12s ease-out; overscroll-behavior: contain; }
  .c-head { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--wr-muted); margin-bottom: 10px; }
  .c-conf { margin-left: auto; font-size: 10.5px; font-weight: 600; text-transform: capitalize; color: var(--wr-text-2);
    background: var(--wr-surface-2); padding: 2px 7px; border-radius: 999px; }
  .c-diff { font-size: 15px; line-height: 1.45; margin-bottom: 10px; padding: 8px 10px; border-radius: 8px;
    background: var(--wr-surface-2); overflow-wrap: anywhere; }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; display: inline-block; }
  .c-cat { font-weight: 600; color: var(--wr-text); }
  .c-sugs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
  .sug { border: 0; border-radius: 7px; padding: 6px 13px; font-size: 13.5px; font-weight: 600; cursor: pointer;
    background: var(--wr-surface-2); color: var(--wr-text); transition: background .12s; }
  .sug:hover { background: var(--wr-surface-hover); }
  .sug.primary { background: var(--wr-brand); color: #fff; }
  .sug.primary:hover { background: var(--wr-brand-hover); }
  .old { text-decoration: line-through; text-decoration-color: #e5484d; color: var(--wr-muted); font-weight: 400; }
  .c-msg { color: var(--wr-text-2); font-size: 13.5px; line-height: 1.55; margin-bottom: 12px; overflow-wrap: anywhere; }
  .c-foot { display: flex; flex-wrap: wrap; gap: 4px; border-top: 1px solid var(--wr-border); padding-top: 8px; margin: 0 -6px; }
  .link { border: 0; background: none; color: var(--wr-muted); font-size: 12.5px; font-weight: 500; padding: 5px 8px; border-radius: 6px; cursor: pointer; }
  .link:hover { background: var(--wr-surface-2); color: var(--wr-text); }

  .panel { position: fixed; top: 16px; right: 16px; width: min(360px, calc(100vw - 16px)); max-height: calc(100vh - 32px);
    display: flex; flex-direction: column; background: var(--wr-surface); color: var(--wr-text);
    border-radius: 14px; pointer-events: auto; font-size: 14px; overflow: hidden;
    box-shadow: var(--wr-shadow-lg); animation: pop .15s ease-out; }
  .p-head { display: flex; align-items: center; gap: 10px; padding: 13px 16px; border-bottom: 1px solid var(--wr-border); flex: none; }
  .logo { width: 28px; height: 28px; border-radius: 50%; background: var(--wr-brand); color: #fff; font-weight: 800;
    display: flex; align-items: center; justify-content: center; font-size: 15px; flex: none; }
  .p-title { font-weight: 700; font-size: 15px; flex: 1; }
  .x { border: 0; background: none; font-size: 22px; line-height: 1; color: var(--wr-muted); cursor: pointer; padding: 2px 7px; border-radius: 6px; }
  .x:hover { background: var(--wr-surface-2); color: var(--wr-text); }

  .p-status { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 8px 14px 0;
    padding: 8px 11px; border-radius: 8px; font-size: 12.5px; line-height: 1.4; flex: none; }
  .p-status.loading { background: var(--wr-load-bg); border: 1px solid var(--wr-load-border); color: var(--wr-load-text); }
  .p-status.error { background: var(--wr-err-bg); border: 1px solid var(--wr-err-border); color: var(--wr-err-text); }
  .p-spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid transparent;
    border-top-color: currentColor; border-right-color: currentColor; animation: spin .7s linear infinite; flex: none; }
  .p-retry { border: 1px solid currentColor; background: transparent; color: inherit; border-radius: 6px;
    padding: 2px 8px; font-size: 12px; font-weight: 600; cursor: pointer; flex: none; }
  .p-retry:hover { opacity: .85; }

  .p-score { display: flex; align-items: center; gap: 14px; padding: 14px 16px 8px; flex: none; }
  .ring { width: 58px; height: 58px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex: none; transition: background .25s ease; }
  .ring > div { width: 46px; height: 46px; border-radius: 50%; background: var(--wr-surface); color: var(--wr-text);
    display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 17px; }
  .p-score-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .p-score-l { font-weight: 700; }
  .p-pill { font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: var(--wr-surface-2); color: var(--wr-text-2); }
  .p-sub { font-size: 12px; color: var(--wr-muted); margin-top: 2px; }

  .p-cats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; padding: 8px 16px 10px; flex: none; }
  .p-cat .bar { height: 4px; border-radius: 2px; margin-bottom: 5px; }
  .p-cat-n { font-weight: 700; font-size: 15px; }
  .p-cat-l { font-size: 11px; color: var(--wr-muted); }

  .p-actions { display: flex; gap: 6px; margin: 2px 16px 10px; flex: none; }
  .accept-all { margin: 0; flex: 1; border: 0; border-radius: 8px; padding: 9px 12px; background: var(--wr-brand); color: #fff;
    font-weight: 700; font-size: 13.5px; cursor: pointer; transition: background .12s; }
  .accept-all:hover { background: var(--wr-brand-hover); }
  .undo-btn { border: 1px solid var(--wr-border-2); background: var(--wr-surface); color: var(--wr-text-2); border-radius: 8px;
    padding: 8px 12px; font-size: 13px; font-weight: 600; cursor: pointer; }
  .undo-btn:hover { background: var(--wr-surface-2); }

  .p-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
    padding: 4px 12px 14px; display: flex; flex-direction: column; gap: 8px; scrollbar-width: thin; }
  .p-item { border: 1px solid var(--wr-border); background: var(--wr-surface); border-radius: 10px; padding: 11px 13px;
    transition: box-shadow .12s, border-color .12s; }
  .p-item:hover { border-color: var(--wr-border-2); box-shadow: 0 2px 10px rgba(17,24,39,.08); }
  .p-item-h { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--wr-muted); margin-bottom: 6px; }
  .p-item-x { font-size: 14.5px; line-height: 1.45; margin-bottom: 6px; overflow-wrap: anywhere; }
  .new { font-weight: 700; color: var(--wr-brand-text); }
  .p-item-m { font-size: 13px; line-height: 1.5; color: var(--wr-text-2); margin-bottom: 10px; overflow-wrap: anywhere; }
  .p-item-a { display: flex; flex-wrap: wrap; gap: 6px; }
  .btn { border: 1px solid var(--wr-border-2); background: var(--wr-surface); color: var(--wr-text-2); border-radius: 6px;
    padding: 5px 12px; font-size: 13px; font-weight: 600; cursor: pointer; transition: background .12s; }
  .btn:hover { background: var(--wr-surface-2); }
  .btn.primary { background: var(--wr-brand); border-color: var(--wr-brand); color: #fff; }
  .btn.primary:hover { background: var(--wr-brand-hover); }
  .p-empty { text-align: center; color: var(--wr-muted); padding: 28px 12px; font-size: 14px; line-height: 1.5; }
  .ai-box { margin: 2px 14px 10px; padding: 10px 12px; border: 1px solid var(--wr-border); border-radius: 10px;
    background: var(--wr-surface-2); flex: none; }
  .ai-head { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--wr-text); margin-bottom: 8px; }
  .ai-tag { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em;
    background: #8b5cf6; color: #fff; padding: 1px 6px; border-radius: 999px; }
  .ai-row { display: flex; gap: 6px; align-items: center; }
  .ai-select { flex: 1; min-width: 0; font: inherit; font-size: 12.5px; padding: 5px 8px; border-radius: 6px;
    border: 1px solid var(--wr-border-2); background: var(--wr-surface); color: var(--wr-text); }
  .ai-prev { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--wr-surface);
    border: 1px solid var(--wr-border); font-size: 13px; line-height: 1.5; color: var(--wr-text); white-space: pre-wrap;
    max-height: 140px; overflow-y: auto; overflow-wrap: anywhere; }
  .ai-meta { font-size: 11px; color: var(--wr-muted); margin-top: 4px; }
  `;

  const ui = {};
  function applyOverlayTheme() {
    if (!ui.wrap) return;
    const t = settings.theme || 'auto';
    ui.wrap.className = 'wr-root' + (t === 'dark' ? ' theme-dark' : t === 'light' ? ' theme-light' : '');
  }

  function buildUI() {
    if (ui.host) {
      if (!ui.host.isConnected) document.documentElement.append(ui.host);
      applyOverlayTheme();
      return;
    }
    // Remove any orphaned overlay hosts to guarantee no duplicate extension UI elements
    for (const stale of document.querySelectorAll('writeright-overlay')) stale.remove();
    const host = document.createElement('writeright-overlay');
    host.setAttribute(
      'style',
      'all:initial !important;position:fixed !important;top:0 !important;left:0 !important;width:0 !important;' +
        'height:0 !important;z-index:2147483647 !important;pointer-events:none !important;display:block !important;'
    );
    const root = host.attachShadow({ mode: 'closed' });
    ui.wrap = h('div', { class: 'wr-root' });
    ui.mirror = h('div', { style: 'position:fixed;visibility:hidden;left:-9999px;top:0' });
    ui.layer = h('div', { 'aria-hidden': 'true' });
    ui.badge = h('div', {
      class: 'badge hidden',
      role: 'button',
      tabindex: '0',
      'aria-label': 'Open WriteRight review panel',
      'aria-expanded': 'false',
      onclick: togglePanel,
      onkeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          togglePanel();
        }
      },
    });
    ui.card = h('div', {
      class: 'card hidden',
      role: 'dialog',
      'aria-label': 'WriteRight suggestion',
      'aria-live': 'polite',
    });
    ui.panel = h('div', {
      class: 'panel hidden',
      role: 'complementary',
      'aria-label': 'WriteRight review panel',
    });
    ui.wrap.append(ui.mirror, ui.layer, ui.badge, ui.card, ui.panel);
    root.append(h('style', null, CSS), ui.wrap);
    // Clicking our UI must not steal focus/selection from the field being edited
    for (const el of [ui.card, ui.panel, ui.badge]) {
      el.addEventListener('mousedown', (e) => e.preventDefault());
    }
    document.documentElement.append(host);
    ui.host = host;
    applyOverlayTheme();
  }

  let activeResizeObs = null;

  function deactivate() {
    if (active) clearTimeout(active.timer);
    if (activeResizeObs) {
      try { activeResizeObs.disconnect(); } catch { /* ignore */ }
      activeResizeObs = null;
    }
    active = null;
    rendered = [];
    hideCard();
    hidePanel();
    if (ui.layer) ui.layer.textContent = '';
    if (ui.badge) ui.badge.className = 'badge hidden';
  }

  function teardown() {
    if (pollTimer) clearInterval(pollTimer);
    if (domObserver) domObserver.disconnect();
    deactivate();
    if (ui.host) ui.host.remove();
  }

  function scheduleRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(render);
  }

  function intersect(r, c) {
    const left = Math.max(r.left, c.left);
    const right = Math.min(r.right, c.right);
    const top = Math.max(r.top, c.top);
    const bottom = Math.min(r.bottom, c.bottom);
    if (right - left < 1 || bottom - top < 1) return null;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function render() {
    rafPending = false;
    if (!ui.host) return;
    const s = active;
    ui.layer.textContent = '';
    rendered = [];
    if (!s || !isOn() || !s.el.isConnected) {
      ui.badge.className = 'badge hidden';
      if (shown) hideCard();
      if (!s || !s.el.isConnected) hidePanel();
      return;
    }
    if (!ui.host.isConnected) document.documentElement.append(ui.host);
    refresh(s);
    const fr = s.el.getBoundingClientRect();
    if (fr.width === 0 && fr.height === 0) {
      ui.badge.className = 'badge hidden';
      return;
    }
    const lists = s.adapter.measure(s.matches);
    const clip = intersect(s.adapter.clip(), { left: 0, top: 0, right: innerWidth, bottom: innerHeight }) ||
      { left: 0, top: 0, right: 0, bottom: 0 };
    const frag = document.createDocumentFragment();
    s.matches.forEach((m, i) => {
      const rects = (lists[i] || []).map((r) => intersect(r, clip)).filter(Boolean);
      rendered.push({ m, rects });
      const isActive = (shown && shown.id === m.id) || hl === m.id;
      for (const r of rects) {
        frag.append(
          h('div', {
            class: `ul ${m.category}${isActive ? ' active' : ''}`,
            style: `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`,
          })
        );
      }
    });
    ui.layer.append(frag);
    updateBadge(s, fr);
    if (shown) {
      const entry = rendered.find((e) => e.m.id === shown.id);
      if (!entry || !entry.rects.length) hideCard();
      else positionCard(entry.rects[0]);
    }
    renderPanel(s);
  }

  function worstCategory(matches) {
    return CAT_ORDER.find((c) => matches.some((m) => m.category === c));
  }

  function updateBadge(s, fr) {
    const b = ui.badge;
    const visible = fr.width > 60 && fr.height > 16 && fr.bottom > 0 && fr.top < innerHeight && fr.right > 0 && fr.left < innerWidth;
    if (!visible) {
      b.className = 'badge hidden';
      return;
    }
    const size = 24;
    const bottom = Math.min(fr.bottom, innerHeight);
    const right = Math.min(fr.right, innerWidth);
    const top = fr.height < 44 ? fr.top + (fr.height - size) / 2 : bottom - size - 8;
    b.style.left = right - size - 8 + 'px';
    b.style.top = top + 'px';
    const n = s.matches.length;
    const minChars = typeof s.minChars === 'number' ? s.minChars : 3;
    const hasEnoughText = typeof s.text === 'string' && s.text.trim().length >= minChars;
    let cls = 'badge';
    if (s.status === 'error') {
      cls += ' error';
      b.textContent = '!';
      b.title = 'Checking unavailable: ' + s.error;
    } else if (s.status === 'checking') {
      cls += ' checking';
      b.textContent = '…';
      b.title = 'Checking your writing…';
    } else if (n) {
      cls += ' count ' + worstCategory(s.matches);
      b.textContent = n > 99 ? '99+' : String(n);
      b.title = `${n} suggestion${n > 1 ? 's' : ''} found${s.partial ? ' (partially checked)' : ''} — click to review`;
    } else if (s.status !== 'done' || !hasEnoughText) {
      // Never show a green check before a check has completed on actual text
      cls += ' idle';
      b.textContent = 'W';
      b.title = 'WriteRight ready — type to check';
    } else if (s.partial) {
      cls += ' partial';
      b.textContent = '~';
      b.title = 'Partially checked (first 20,000 characters) — no issues found in checked portion';
    } else {
      cls += ' ok';
      b.textContent = '✓';
      b.title = 'No issues found';
    }
    b.className = cls;
  }

  // ------------------------------------------------------------ suggestion card
  function showCard(m, rect, pinned = false) {
    const s = active;
    if (!s || !s.matches.some((x) => x.id === m.id)) return;
    shown = { id: m.id, pinned };
    const cat = CATS[m.category] || CATS.correctness;
    const primaryRep = m.replacements.length ? m.replacements[0] : null;
    const extraReps = m.replacements.slice(1, 4);
    const c = ui.card;
    c.textContent = '';
    appendChildren(c,
      h('div', { class: 'c-head' },
        h('span', { class: 'dot', style: `background:${cat.color}` }),
        h('span', { class: 'c-cat' }, cat.label),
        h('span', null, '·'),
        h('span', null, m.title || 'Suggestion'),
        m.confidence ? h('span', { class: 'c-conf', title: 'Suggestion reliability' }, m.confidence) : null
      ),
      h('div', { class: 'c-diff' },
        h('span', { class: 'old' }, visibleText(m.errorText)),
        primaryRep !== null
          ? [' → ', h('span', { class: 'new' }, primaryRep === '' ? '(remove)' : visibleText(primaryRep))]
          : null
      ),
      h('div', { class: 'c-msg' }, m.message || m.explanation || ''),
      m.replacements.length
        ? h('div', { class: 'c-sugs' },
            h('button', { class: 'sug primary', onclick: () => accept(s, m, primaryRep) }, 'Accept'),
            extraReps.map((r) =>
              h('button', { class: 'sug', onclick: () => accept(s, m, r) },
                r === '' ? 'Remove' : visibleText(r))
            )
          )
        : null,
      h('div', { class: 'c-foot' },
        h('button', { class: 'link', onclick: () => ignore(s, m) }, 'Dismiss'),
        m.isSpelling ? h('button', { class: 'link', onclick: () => addToDictionary(s, m) }, 'Add to dictionary') : null,
        h('button', { class: 'link', style: 'margin-left:auto', onclick: () => { hideCard(); openPanel(); } }, 'See all')
      )
    );
    c.classList.remove('hidden');
    positionCard(rect);
    scheduleRender();
  }

  function positionCard(rect) {
    const c = ui.card;
    const margin = 8;
    const vw = Math.max(200, innerWidth || 320);
    const vh = Math.max(200, innerHeight || 320);
    const maxW = Math.max(200, vw - margin * 2);
    const w = Math.min(c.offsetWidth || 340, maxW);
    const ch = Math.min(c.offsetHeight || 170, vh - margin * 2);
    const left = Math.min(Math.max(margin, rect.left), Math.max(margin, vw - w - margin));
    let top = rect.bottom + 6;
    if (top + ch > vh - margin && rect.top - ch - 6 >= margin) {
      top = rect.top - ch - 6;
    }
    top = Math.min(Math.max(margin, top), Math.max(margin, vh - ch - margin));
    c.style.left = left + 'px';
    c.style.top = top + 'px';
    c.style.maxHeight = Math.max(120, vh - margin * 2) + 'px';
  }

  function positionPanel() {
    if (!ui.panel || ui.panel.classList.contains('hidden')) return;
    const vw = Math.max(200, innerWidth || 320);
    const vh = Math.max(200, innerHeight || 320);
    const margin = vw < 480 ? 8 : 16;
    const width = Math.min(360, Math.max(240, vw - margin * 2));
    const maxH = Math.max(200, vh - margin * 2);
    ui.panel.style.top = margin + 'px';
    ui.panel.style.right = margin + 'px';
    ui.panel.style.width = width + 'px';
    ui.panel.style.maxHeight = maxH + 'px';
  }

  function hideCard() {
    if (!shown) return;
    shown = null;
    if (ui.card) ui.card.classList.add('hidden');
    scheduleRender();
  }

  // ------------------------------------------------------------------ actions
  const MAX_UNDO = 30;

  function applyMatch(s, m, rep, { recordUndo = true, schedule = true } = {}) {
    refresh(s, { schedule: false });
    const cur = s.adapter.getText();
    const valid = Engine
      ? Engine.validateMatchAgainstText(m, cur)
      : m.offset >= 0 && m.offset + m.length <= cur.length && cur.slice(m.offset, m.offset + m.length) === m.errorText;
    if (!valid) return null;
    if (typeof rep !== 'string' || rep === 'null' || rep === 'undefined' || rep === m.errorText) return null;

    const expected = cur.slice(0, m.offset) + rep + cur.slice(m.offset + m.length);
    const replaced = s.adapter.replace(m.offset, m.offset + m.length, rep);
    const after = s.adapter.getText();

    // Never report success or clear suggestions if the editor text does not match expected
    if (!replaced || after !== expected) {
      s.text = after;
      s.error = 'Could not safely apply this correction in this editor. You can edit the word manually.';
      s.status = 'error';
      s.lastCheckedKey = '';
      return null;
    }

    const edit = { offset: m.offset, length: m.length, errorText: m.errorText, replacement: rep, match: { ...m } };
    const remaining = s.matches.filter((x) => x.id !== m.id);
    s.matches = shiftMatches(remaining, cur, after);
    s.text = after;
    s.error = '';
    s.lastCheckedKey = '';

    if (recordUndo) {
      s.undoStack = [
        ...(s.undoStack || []),
        { type: 'single', beforeText: cur, afterText: after, edits: [edit] },
      ].slice(-MAX_UNDO);
    }
    if (schedule) {
      // Never award a premature 100 score before re-checking actual resulting text
      if (!s.matches.length) s.status = 'checking';
      scheduleCheck(s, 0);
    }
    return edit;
  }

  function bumpFixes(n = 1) {
    if (!alive()) return;
    chrome.storage.local.get({ fixes: 0 }, ({ fixes }) => chrome.storage.local.set({ fixes: (fixes || 0) + n }));
  }

  function accept(s, m, rep) {
    hideCard();
    if (applyMatch(s, m, rep)) {
      bumpFixes();
      panelSig = '';
      renderPanel(s);
    } else {
      panelSig = '';
      renderPanel(s);
      scheduleCheck(s, 300);
    }
    scheduleRender();
  }

  function acceptAll(s) {
    refresh(s, { schedule: false });
    const beforeText = s.adapter.getText();
    const plan = Engine && typeof Engine.planBatchReplacement === 'function'
      ? Engine.planBatchReplacement(beforeText, s.matches, { skipAmbiguous: true })
      : null;

    if (!plan || !plan.ok || !plan.edits.length) {
      hideCard();
      scheduleRender();
      return;
    }

    // Atomic single-pass replacement for textarea/input and virtualized rich-text editors
    // (prevents multi-step selection race conditions such as Lexical duplicating words)
    const preferAtomic =
      typeof s.adapter.replaceAllAtomic === 'function' &&
      (s.el.tagName === 'TEXTAREA' || s.el.tagName === 'INPUT' || !!s.adapter.virtualized);

    let appliedOk = false;
    let usedAtomic = false;
    if (preferAtomic) {
      usedAtomic = true;
      appliedOk = s.adapter.replaceAllAtomic(plan.expectedText) && s.adapter.getText() === plan.expectedText;
    } else {
      let ok = true;
      for (const e of plan.edits) {
        const stepBefore = s.adapter.getText();
        const stepExpected = stepBefore.slice(0, e.offset) + e.replacement + stepBefore.slice(e.offset + e.length);
        if (stepBefore.slice(e.offset, e.offset + e.length) !== e.errorText) {
          ok = false;
          break;
        }
        if (!s.adapter.replace(e.offset, e.offset + e.length, e.replacement) || s.adapter.getText() !== stepExpected) {
          ok = false;
          break;
        }
      }
      appliedOk = ok && s.adapter.getText() === plan.expectedText;
    }

    const actualAfter = s.adapter.getText();
    if (!appliedOk || actualAfter !== plan.expectedText) {
      // Verification failed: never report success or show a false 100 score
      s.text = actualAfter;
      s.status = 'error';
      s.error = 'Could not verify all replacements in this editor. Please apply suggestions one by one or edit manually.';
      s.lastCheckedKey = '';
      hideCard();
      panelSig = '';
      renderPanel(s);
      scheduleRender();
      scheduleCheck(s, 300);
      return;
    }

    const appliedIds = new Set(plan.edits.map((e) => e.match.id));
    const remaining = s.matches.filter((m) => !appliedIds.has(m.id));
    s.matches = shiftMatches(remaining, beforeText, actualAfter);
    s.text = actualAfter;
    s.error = '';
    s.lastCheckedKey = '';
    s.undoStack = [
      ...(s.undoStack || []),
      { type: 'batch', atomic: usedAtomic, beforeText, afterText: actualAfter, edits: plan.edits },
    ].slice(-MAX_UNDO);
    bumpFixes(plan.edits.length);
    // Mark checking until actual text is re-verified so score never fakes 100
    if (!s.matches.length) s.status = 'checking';
    scheduleCheck(s, 0);
    hideCard();
    panelSig = '';
    renderPanel(s);
    scheduleRender();
  }

  function undoLast(s) {
    if (!s || !s.el || !s.el.isConnected || !s.undoStack || !s.undoStack.length) return false;
    const entry = s.undoStack[s.undoStack.length - 1];
    const cur = s.adapter.getText();
    // Never silently overwrite text if the user edited the field since the correction
    if (cur !== entry.afterText) {
      s.undoStack = [];
      panelSig = '';
      renderPanel(s);
      return false;
    }

    let ok = false;
    if ((entry.atomic || s.adapter.virtualized) && typeof s.adapter.replaceAllAtomic === 'function') {
      ok = s.adapter.replaceAllAtomic(entry.beforeText) && s.adapter.getText() === entry.beforeText;
    } else {
      // Revert edits in reverse application order (left-to-right for batch, since batch applied right-to-left)
      const toRevert = [...entry.edits].reverse();
      ok = true;
      for (const e of toRevert) {
        const nowText = s.adapter.getText();
        if (nowText.slice(e.offset, e.offset + e.replacement.length) !== e.replacement) {
          ok = false;
          break;
        }
        if (!s.adapter.replace(e.offset, e.offset + e.replacement.length, e.errorText)) {
          ok = false;
          break;
        }
      }
      ok = ok && s.adapter.getText() === entry.beforeText;
    }

    if (!ok) {
      s.status = 'error';
      s.error = 'Could not verify undo in this editor.';
      s.lastCheckedKey = '';
      panelSig = '';
      renderPanel(s);
      scheduleCheck(s, 300);
      return false;
    }

    s.undoStack = s.undoStack.slice(0, -1);
    const afterUndo = s.adapter.getText();
    const restored = entry.edits.filter((e) => e.match).map((e) => ({ ...e.match }));
    const shiftedExisting = shiftMatches(s.matches, cur, afterUndo);
    const seen = new Set(restored.map((m) => `${m.offset}|${m.length}|${m.ruleId}`));
    const merged = [...restored];
    for (const m of shiftedExisting) {
      const key = `${m.offset}|${m.length}|${m.ruleId}`;
      if (!seen.has(key)) merged.push(m);
    }
    merged.sort((a, b) => a.offset - b.offset);
    s.text = afterUndo;
    s.matches = merged;
    s.error = '';
    s.status = 'done';
    s.lastCheckedKey = '';
    hideCard();
    panelSig = '';
    renderPanel(s);
    scheduleRender();
    return true;
  }

  function ignore(s, m) {
    ignored.add(ignoreKey(m));
    s.matches = filterMatches(s.matches);
    hideCard();
    panelSig = '';
    renderPanel(s);
    scheduleRender();
  }

  function addToDictionary(s, m) {
    const word = m.errorText.trim();
    if (word && !settings.dictionary.includes(word)) {
      settings.dictionary = [...settings.dictionary, word];
      if (alive()) chrome.storage.sync.set({ dictionary: settings.dictionary });
    }
    if (word && DictEngine) {
      const res = DictEngine.addOrUpdateEntry(dictionaryEntries, { word }, { allowUpdate: false });
      if (res.ok) {
        dictionaryEntries = res.entries;
        if (alive()) chrome.storage.local.set({ dictionaryEntries });
      }
    }
    s.matches = filterMatches(s.matches);
    hideCard();
    panelSig = '';
    renderPanel(s);
    scheduleRender();
  }

  // --------------------------------------------------- optional AI assistant
  function getAiTarget(s) {
    const full = s.adapter.getText();
    if (!full || !full.trim()) return null;

    // 1. Prefer user's explicit selection (never automatically sends full document)
    if (s.el.tagName === 'TEXTAREA' || s.el.tagName === 'INPUT') {
      const start = s.el.selectionStart;
      const end = s.el.selectionEnd;
      if (typeof start === 'number' && typeof end === 'number' && end > start) {
        const selected = full.slice(start, end);
        if (selected.trim().length >= 2) return { start, end, text: selected, mode: 'selection' };
      }
      // Fallback: current paragraph/sentence around caret only (capped at 2500 chars)
      const caret = typeof start === 'number' ? start : full.length;
      let pStart = full.lastIndexOf('\n', Math.max(0, caret - 1));
      pStart = pStart === -1 ? 0 : pStart + 1;
      let pEnd = full.indexOf('\n', caret);
      pEnd = pEnd === -1 ? full.length : pEnd;
      const para = full.slice(pStart, pEnd);
      if (para.trim().length >= 2 && para.length <= 2500) {
        return { start: pStart, end: pEnd, text: para, mode: 'paragraph' };
      }
      return null;
    }

    // Contenteditable: check window selection inside editor
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const selText = sel.toString();
      if (selText.trim().length >= 2) {
        const idx = full.indexOf(selText);
        if (idx >= 0) return { start: idx, end: idx + selText.length, text: selText, mode: 'selection' };
      }
    }
    // Fallback: first non-empty paragraph up to 2500 chars
    const pEnd = full.indexOf('\n');
    const end = pEnd === -1 ? full.length : pEnd;
    const para = full.slice(0, end);
    if (para.trim().length >= 2 && para.length <= 2500) {
      return { start: 0, end, text: para, mode: 'paragraph' };
    }
    return null;
  }

  async function triggerAiAction(s, actionId) {
    if (!alive() || !settings.aiEnabled) return;
    if (s.ai && s.ai.status === 'loading') return; // prevent duplicate concurrent clicks
    const target = getAiTarget(s);
    if (!target) {
      s.ai = { status: 'error', actionId, target: null, result: null, error: 'Select a sentence or paragraph (up to 2,500 chars) first.', copyStatus: '' };
      panelSig = '';
      renderPanel(s);
      return;
    }
    s.ai = { status: 'loading', actionId, target, result: null, error: '', copyStatus: '' };
    panelSig = '';
    renderPanel(s);

    let res;
    try {
      res = await chrome.runtime.sendMessage({
        type: 'aiAction',
        actionId,
        text: target.text,
        userTriggered: true,
      });
    } catch {
      res = { error: 'Extension unavailable. Reload the page.' };
    }

    if (!s.el.isConnected) return;
    if (!res || res.error) {
      s.ai = { status: 'error', actionId, target, result: null, error: (res && res.error) || 'AI request failed.', copyStatus: '' };
    } else {
      s.ai = { status: 'ready', actionId, target, result: res, error: '', copyStatus: '' };
    }
    panelSig = '';
    renderPanel(s);
  }

  async function copyAiResult(s) {
    if (!s || !s.ai || s.ai.status !== 'ready' || !s.ai.result) return false;
    const text = s.ai.result.resultText || '';
    if (!text) return false;
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(text);
      s.ai.copyStatus = 'Copied ✓';
      panelSig = '';
      renderPanel(s);
      return true;
    } catch {
      s.ai.copyStatus = 'Copy failed — clipboard permission denied.';
      panelSig = '';
      renderPanel(s);
      return false;
    }
  }

  function applyAiResult(s) {
    if (!s || !s.el || !s.el.isConnected) return false;
    if (!s.ai || s.ai.status !== 'ready' || !s.ai.result || !s.ai.target || !s.ai.result.replaceable) return false;
    const { start, end, text: expectedOrig } = s.ai.target;
    const replacement = s.ai.result.resultText;
    const cur = s.adapter.getText();
    // Never silently overwrite if user edited the target text while AI was running
    if (cur.slice(start, end) !== expectedOrig) {
      s.ai.error = 'Original text changed — discarded to avoid overwriting your edits.';
      s.ai.status = 'error';
      s.ai.result = null;
      s.ai.copyStatus = '';
      panelSig = '';
      renderPanel(s);
      return false;
    }
    const ok = s.adapter.replace(start, end, replacement);
    if (ok) {
      const after = s.adapter.getText();
      s.undoStack = [
        ...(s.undoStack || []),
        {
          type: 'single',
          beforeText: cur,
          afterText: after,
          edits: [{ offset: start, length: expectedOrig.length, errorText: expectedOrig, replacement, match: null }],
        },
      ].slice(-MAX_UNDO);
      s.matches = shiftMatches(s.matches, cur, after);
      s.text = after;
      s.lastCheckedKey = '';
      s.ai = { status: 'idle', actionId: s.ai.actionId, target: null, result: null, error: '', copyStatus: '' };
      scheduleCheck(s, 300);
      panelSig = '';
      renderPanel(s);
      scheduleRender();
      return true;
    }
    return false;
  }

  function renderAiSection(s) {
    if (!settings.aiEnabled) return null;
    const ai = s.ai || { status: 'idle', actionId: 'rewrite', target: null, result: null, error: '' };
    const select = h('select', {
      class: 'ai-select',
      'aria-label': 'Choose AI writing action',
      onchange: (e) => { ai.actionId = e.target.value; },
    }, AI_ACTION_LIST.map(([id, label]) =>
      h('option', { value: id, selected: ai.actionId === id }, label)
    ));

    return h('div', { class: 'ai-box' },
      h('div', { class: 'ai-head' },
        h('span', { class: 'ai-tag' }, 'AI'),
        h('span', null, 'AI Writing Assistant'),
        h('span', { class: 'ai-meta', style: 'margin-left:auto;margin-top:0' }, 'Approval required')
      ),
      h('div', { class: 'ai-row' },
        select,
        h('button', {
          type: 'button',
          class: 'btn primary',
          disabled: ai.status === 'loading',
          onclick: () => triggerAiAction(s, select.value),
        }, ai.status === 'loading' ? 'Working…' : 'Run')
      ),
      ai.status === 'loading'
        ? h('div', { class: 'ai-meta', role: 'status', 'aria-live': 'polite' }, 'Generating with AI (using selected/current text only)…')
        : null,
      ai.status === 'error'
        ? h('div', { class: 'ai-meta', style: 'color:var(--wr-err-text)', role: 'alert' }, ai.error)
        : null,
      ai.status === 'ready' && ai.result
        ? h('div', null,
            h('div', { class: 'ai-prev' }, ai.result.resultText),
            h('div', { class: 'ai-meta' }, `Generated by AI (${ai.result.provider}${ai.result.model ? ' · ' + ai.result.model : ''})`),
            h('div', { class: 'p-item-a', style: 'margin-top:8px' },
              ai.result.replaceable
                ? h('button', { type: 'button', class: 'btn primary', onclick: () => applyAiResult(s) }, 'Apply')
                : null,
              h('button', {
                type: 'button',
                class: 'btn',
                onclick: () => copyAiResult(s),
              }, 'Copy'),
              h('button', {
                type: 'button',
                class: 'btn',
                onclick: () => { s.ai = { status: 'idle', actionId: ai.actionId, target: null, result: null, error: '', copyStatus: '' }; panelSig = ''; renderPanel(s); },
              }, 'Discard')
            ),
            ai.copyStatus ? h('div', { class: 'ai-meta', role: 'status', 'aria-live': 'polite' }, ai.copyStatus) : null
          )
        : null
    );
  }

  // -------------------------------------------------------------------- panel
  let panelSig = '';
  function openPanel() {
    if (!active) return;
    panelSig = '';
    ui.panel.classList.remove('hidden');
    if (ui.badge) ui.badge.setAttribute('aria-expanded', 'true');
    positionPanel();
    scheduleRender();
  }
  function hidePanel() {
    if (ui.panel) ui.panel.classList.add('hidden');
    if (ui.badge) ui.badge.setAttribute('aria-expanded', 'false');
    hl = null;
  }
  function togglePanel() {
    if (ui.panel.classList.contains('hidden')) openPanel();
    else hidePanel();
  }

  function renderPanel(s) {
    if (ui.panel.classList.contains('hidden')) return;
    positionPanel();
    const undoLen = (s.undoStack || []).length;
    const wordsQuick = (s.text.match(/\S+/g) || []).length;
    const sig = `${s.status}|${s.error}|${s.language}|${s.text.length}|${wordsQuick}|${undoLen}|${settings.theme}|${settings.aiEnabled}|${s.ai ? s.ai.status + ':' + s.ai.error + ':' + (s.ai.copyStatus || '') : ''}|${s.matches.map((m) => m.id + ':' + m.offset).join(',')}`;
    if (sig === panelSig) return;
    panelSig = sig;

    const analysis = Engine
      ? Engine.calculateWritingScore(s.text, s.matches, { status: s.status })
      : {
          score: s.status === 'done' && wordsQuick > 0 ? 100 : null,
          state: s.status === 'error' ? 'error' : wordsQuick === 0 ? 'empty' : s.status === 'done' ? 'scored' : 'pending',
          display: s.status === 'error' ? '!' : wordsQuick === 0 ? '–' : s.status === 'done' ? '100' : '…',
          label: s.status === 'error' ? 'Score unavailable' : wordsQuick === 0 ? 'No text to score' : 'Overall score',
          words: wordsQuick,
          totalSuggestions: s.matches.length,
          counts: Object.fromEntries(CAT_ORDER.map((c) => [c, s.matches.filter((m) => m.category === c).length])),
        };

    const words = analysis.words;
    const counts = analysis.counts;
    const totalSuggestions = analysis.totalSuggestions;
    const hasScore = analysis.score !== null;
    const score = hasScore ? analysis.score : 0;
    const scoreColor = !hasScore
      ? 'var(--wr-ring-track)'
      : score >= 85
        ? '#15c39a'
        : score >= 60
          ? '#f5a524'
          : '#e5484d';
    const scoreBadge = !hasScore
      ? (analysis.state === 'pending' ? 'Checking' : analysis.state === 'error' ? 'Offline' : 'Ready')
      : score >= 90
        ? 'Excellent'
        : score >= 75
          ? 'Good'
          : score >= 55
            ? 'Fair'
            : 'Needs work';
    const ringBg = hasScore
      ? `conic-gradient(${scoreColor} ${score * 3.6}deg,var(--wr-ring-track) 0)`
      : 'var(--wr-ring-track)';
    const fixable = s.matches.filter((m) => m.replacements.length && !m.ambiguous && m.confidence !== 'low').length;
    const spellingMatches = s.matches.filter((m) => m.isSpelling);
    const grammarMatches = s.matches.filter((m) => !m.isSpelling);
    const minChars = typeof s.minChars === 'number' ? s.minChars : 3;
    const hasEnoughText = typeof s.text === 'string' && s.text.trim().length >= minChars;
    const scrollTop = ui.panel.querySelector('.p-list')?.scrollTop || 0;

    const p = ui.panel;
    p.textContent = '';
    appendChildren(p,
      h('div', { class: 'p-head' },
        h('div', { class: 'logo', 'aria-hidden': 'true' }, 'W'),
        h('div', { class: 'p-title' }, 'WriteRight'),
        h('button', { type: 'button', class: 'x', title: 'Close (Esc)', 'aria-label': 'Close review panel', onclick: hidePanel }, '×')
      ),
      s.status === 'checking'
        ? h('div', { class: 'p-status loading', role: 'status', 'aria-live': 'polite' },
            h('span', { style: 'display:flex;align-items:center;gap:8px' },
              h('span', { class: 'p-spinner', 'aria-hidden': 'true' }),
              'Checking your writing…'
            )
          )
        : null,
      s.status === 'error'
        ? h('div', { class: 'p-status error', role: 'alert' },
            h('span', null, s.error || 'Checking unavailable.'),
            h('button', {
              type: 'button',
              class: 'p-retry',
              onclick: () => { s.lastCheckedKey = ''; scheduleCheck(s, 0); },
            }, 'Retry')
          )
        : null,
      s.partial && s.status === 'done'
        ? h('div', { class: 'p-status loading', role: 'status' },
            h('span', null, 'Partially checked: document exceeds 20,000 characters.')
          )
        : null,
      h('div', { class: 'p-score', 'aria-live': 'polite' },
        h('div', { class: 'ring', style: `background:${ringBg}`, 'aria-label': `Writing score ${analysis.display}` },
          h('div', null, analysis.display)),
        h('div', null,
          h('div', { class: 'p-score-top' },
            h('div', { class: 'p-score-l' }, analysis.label),
            h('span', { class: 'p-pill' }, s.partial && s.status === 'done' ? 'Partial' : scoreBadge)
          ),
          h('div', { class: 'p-sub' }, `${words} word${words === 1 ? '' : 's'} · ${totalSuggestions} suggestion${totalSuggestions === 1 ? '' : 's'}`),
          s.language ? h('div', { class: 'p-sub' }, s.language) : null
        )
      ),
      h('div', { class: 'p-cats' },
        CAT_ORDER.map((k) =>
          h('div', { class: 'p-cat' },
            h('div', { class: 'bar', style: `background:${CATS[k].color}` }),
            h('div', { class: 'p-cat-n' }, String(counts[k])),
            h('div', { class: 'p-cat-l' }, CATS[k].label)
          )
        )
      ),
      (fixable > 1 || undoLen > 0)
        ? h('div', { class: 'p-actions' },
            fixable > 1 ? h('button', { class: 'accept-all', onclick: () => acceptAll(s) }, `Accept all ${fixable} suggestions`) : null,
            undoLen > 0 ? h('button', { class: 'undo-btn', onclick: () => undoLast(s) }, 'Undo') : null
          )
        : null,
      renderAiSection(s),
      h('div', { class: 'p-list' },
        s.matches.length
          ? [
              spellingMatches.length
                ? [
                    h('div', { class: 'p-sec-h' }, `Spelling (${spellingMatches.length})`),
                    ...spellingMatches.map((m) => panelItem(s, m)),
                  ]
                : null,
              grammarMatches.length
                ? [
                    h('div', { class: 'p-sec-h' }, `Grammar & Style (${grammarMatches.length})`),
                    ...grammarMatches.map((m) => panelItem(s, m)),
                  ]
                : null,
            ]
          : h('div', { class: 'p-empty' },
              s.status === 'checking'
                ? 'Checking your writing…'
                : s.status === 'error'
                  ? s.error
                  : !hasEnoughText || s.status !== 'done'
                    ? 'Start typing to check spelling and grammar.'
                    : s.partial
                      ? 'No issues found in the first 20,000 characters.'
                      : '🎉 No issues found. Nice writing!')
      )
    );
    const list = p.querySelector('.p-list');
    if (list) list.scrollTop = scrollTop;
  }

  function panelItem(s, m) {
    const c = CATS[m.category] || CATS.correctness;
    const altReps = m.replacements.length > 1 ? m.replacements.slice(1, 3) : [];
    const headerLabel = m.isSpelling ? 'Spelling' : `${c.label} · ${m.title || 'Suggestion'}`;
    return h('div', {
        class: 'p-item',
        onmouseenter: () => { hl = m.id; scheduleRender(); },
        onmouseleave: () => { hl = null; scheduleRender(); },
      },
      h('div', { class: 'p-item-h' },
        h('span', { class: 'dot', style: `background:${c.color}` }),
        h('span', null, headerLabel),
        m.confidence ? h('span', { class: 'c-conf' }, m.confidence) : null
      ),
      h('div', { class: 'p-item-x' },
        h('span', { class: m.replacements.length ? 'old' : '' }, visibleText(m.errorText)),
        m.replacements.length ? [' → ', h('span', { class: 'new' }, m.replacements[0] === '' ? '(remove)' : visibleText(m.replacements[0]))] : null
      ),
      h('div', { class: 'p-item-m' }, m.message),
      h('div', { class: 'p-item-a' },
        m.replacements.length ? h('button', { class: 'btn primary', onclick: () => accept(s, m, m.replacements[0]) }, m.ambiguous ? visibleText(m.replacements[0]) : 'Accept') : null,
        altReps.map((alt) =>
          h('button', { class: 'btn', onclick: () => accept(s, m, alt) }, visibleText(alt))
        ),
        h('button', { class: 'btn', onclick: () => ignore(s, m) }, 'Dismiss'),
        m.isSpelling ? h('button', { class: 'btn', onclick: () => addToDictionary(s, m) }, 'Add to dictionary') : null
      )
    );
  }

  // ------------------------------------------------------------- interaction
  function hitTest(x, y) {
    for (const { m, rects } of rendered) {
      for (const r of rects) {
        if (x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 3) return { m, rect: r };
      }
    }
    return null;
  }

  function activate(el) {
    buildUI();
    if (active && active.el === el) return;
    if (activeResizeObs) {
      try { activeResizeObs.disconnect(); } catch { /* ignore */ }
      activeResizeObs = null;
    }
    hideCard();
    active = getState(el);
    lastUnsupported = null;
    if (typeof ResizeObserver !== 'undefined') {
      try {
        activeResizeObs = new ResizeObserver(() => scheduleRender());
        activeResizeObs.observe(el);
      } catch { activeResizeObs = null; }
    }
    panelSig = '';
    refresh(active);
    if (active.status === 'idle') scheduleCheck(active, 250);
    scheduleRender();
  }

  const inOurUI = (e) => ui.host && e.composedPath().includes(ui.host);

  document.addEventListener('focusin', (e) => {
    if (!isOn() || inOurUI(e)) return;
    const el = resolveField(e.composedPath()[0]);
    if (el) activate(el);
  }, true);

  let composing = false;

  document.addEventListener('compositionstart', () => {
    composing = true;
  }, true);

  document.addEventListener('compositionend', (e) => {
    composing = false;
    if (!active) return;
    const t = e.composedPath()[0];
    if (t === active.el || (t && t.nodeType === 1 && active.el.contains(t))) {
      if (refresh(active) && shown) hideCard();
      scheduleRender();
    }
  }, true);

  document.addEventListener('input', (e) => {
    if (!active || composing) return;
    const t = e.composedPath()[0];
    if (t === active.el || (t && t.nodeType === 1 && active.el.contains(t))) {
      if (refresh(active) && shown) hideCard();
      scheduleRender();
    }
  }, true);

  document.addEventListener('paste', (e) => {
    if (!active) return;
    const t = e.composedPath()[0];
    if (t === active.el || (t && t.nodeType === 1 && active.el.contains(t))) {
      setTimeout(() => {
        if (!active || !active.el.isConnected) return;
        if (refresh(active) && shown) hideCard();
        scheduleRender();
      }, 0);
    }
  }, true);

  document.addEventListener('scroll', scheduleRender, { capture: true, passive: true });
  window.addEventListener('resize', scheduleRender, { passive: true });
  const handleNavChange = () => {
    if (active && !active.el.isConnected) deactivate();
    else scheduleRender();
  };
  window.addEventListener('hashchange', handleNavChange, { passive: true });
  window.addEventListener('popstate', handleNavChange, { passive: true });

  // Report honest compatibility status to popup on demand
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.type !== 'getPageStatus') return false;
      if (!settings.enabled) {
        sendResponse({ state: 'checking_paused', label: 'Checking paused', detail: 'WriteRight is turned off globally.' });
        return false;
      }
      if (siteDisabled()) {
        sendResponse({ state: 'checking_paused', label: 'Checking paused', detail: 'WriteRight is disabled on this website.' });
        return false;
      }
      if (active && active.el && active.el.isConnected) {
        const catLabel = (active.adapter && active.adapter.category) || active.kind;
        const engineTag = active.adapter && active.adapter.richEngine ? ` (${active.adapter.richEngine})` : '';
        const hasText = typeof active.text === 'string' && active.text.trim().length >= (active.minChars || 3);
        if (active.status === 'checking') {
          sendResponse({ state: 'checking', label: 'Checking your message…', editorKind: active.kind, category: catLabel, detail: `Checking ${catLabel}${engineTag}…` });
        } else if (active.matches.length > 0) {
          sendResponse({
            state: 'suggestions',
            label: `${active.matches.length} suggestion${active.matches.length === 1 ? '' : 's'} available`,
            editorKind: active.kind,
            category: catLabel,
            count: active.matches.length,
            detail: `Writing area supported: ${catLabel}${engineTag}${active.partial ? ' (partially checked)' : ''}.`,
          });
        } else if (!hasText || active.status !== 'done') {
          sendResponse({
            state: 'detected',
            label: 'Writing area detected — ready to check',
            editorKind: active.kind,
            category: catLabel,
            count: 0,
            detail: `Active ${catLabel}${engineTag} detected. Type to check.`,
          });
        } else {
          sendResponse({
            state: 'supported',
            label: 'Writing area supported',
            editorKind: active.kind,
            category: catLabel,
            count: 0,
            detail: `Active ${catLabel}${engineTag} checked — no issues found${active.partial ? ' in checked portion' : ''}.`,
          });
        }
        return false;
      }
      if (lastUnsupported) {
        sendResponse({ state: 'unsupported', label: 'Unsupported editor', detail: lastUnsupported.reason });
        return false;
      }
      sendResponse({ state: 'idle', label: 'Site allowed', detail: 'Content script loaded. Click into a writing area to start checking.' });
      return false;
    });
  }

  let hoverTimer = 0;
  let hideTimer = 0;
  document.addEventListener('mousemove', (e) => {
    if (!active || (!rendered.length && !shown)) return;
    const overCard = shown && e.composedPath().includes(ui.card);
    const hit = overCard ? null : hitTest(e.clientX, e.clientY);
    if (hit || overCard) {
      clearTimeout(hideTimer);
      hideTimer = 0;
    }
    if (hit) {
      if (!shown || shown.id !== hit.m.id) {
        clearTimeout(hoverTimer);
        const { m, rect } = hit;
        hoverTimer = setTimeout(() => showCard(m, rect), shown ? 120 : 350);
      }
    } else {
      clearTimeout(hoverTimer);
      if (shown && !overCard && !shown.pinned && !hideTimer) {
        hideTimer = setTimeout(() => { hideTimer = 0; hideCard(); }, 450);
      }
    }
  }, { passive: true });

  document.addEventListener('mouseup', (e) => {
    if (!active || inOurUI(e) || e.button !== 0) return;
    const hit = hitTest(e.clientX, e.clientY);
    if (hit) {
      clearTimeout(hoverTimer);
      showCard(hit.m, hit.rect, true);
    } else if (shown) {
      hideCard();
    }
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (shown || (ui.panel && !ui.panel.classList.contains('hidden')))) {
      hideCard();
      hidePanel();
    } else if (e.altKey && e.shiftKey && (e.key === 'W' || e.key === 'w') && active && ui.panel) {
      e.preventDefault();
      togglePanel();
    }
  }, true);

  // Catch layout changes we don't get events for (fonts loading, DOM shifts, etc.)
  const pollTimer = setInterval(() => {
    if (document.hidden || !active) return;
    if (!active.el.isConnected) {
      deactivate();
      return;
    }
    scheduleRender();
  }, 800);

  // Detect dynamically added/removed editors and editable attribute changes (SPAs, modal composers)
  const lifecycle = Adapters && Adapters.EditorLifecycle
    ? new Adapters.EditorLifecycle({
        target: document.documentElement,
        onMutation: () => {
          if (active && !active.el.isConnected) {
            deactivate();
          }
          if (!active && isOn()) {
            maybeActivateFocused();
          }
        },
      })
    : null;
  if (lifecycle) lifecycle.start();
  const domObserver = lifecycle
    ? { disconnect: () => lifecycle.stop() }
    : (typeof MutationObserver !== 'undefined'
        ? (() => {
            let obsPending = false;
            const obs = new MutationObserver(() => {
              if (obsPending) return;
              obsPending = true;
              requestAnimationFrame(() => {
                obsPending = false;
                if (active && !active.el.isConnected) deactivate();
                if (!active && isOn()) maybeActivateFocused();
              });
            });
            if (document.documentElement) obs.observe(document.documentElement, { childList: true, subtree: true });
            return obs;
          })()
        : null);

  // ---------------------------------------------------------------- settings
  function maybeActivateFocused() {
    if (!isOn()) return;
    const el = resolveField(deepActiveElement());
    if (el) activate(el);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.dictionaryEntries) {
      dictionaryEntries = Array.isArray(changes.dictionaryEntries.newValue) ? changes.dictionaryEntries.newValue : [];
      if (active) {
        active.matches = filterMatches(active.matches);
        active.lastCheckedKey = '';
        scheduleCheck(active, 50);
      }
      scheduleRender();
      return;
    }
    if (area !== 'sync') return;
    for (const k of Object.keys(changes)) {
      if (k in DEFAULTS) settings[k] = changes[k].newValue ?? DEFAULTS[k];
    }
    if (changes.theme) applyOverlayTheme();
    if (!isOn()) {
      hideCard();
      hidePanel();
      active = null;
    } else {
      if (!active) maybeActivateFocused();
      if (active && (changes.language || changes.picky || changes.grammarProvider)) {
        active.matches = [];
        active.lastCheckedKey = '';
        scheduleCheck(active, 50);
      }
      if (active && changes.dictionary) active.matches = filterMatches(active.matches);
    }
    scheduleRender();
  });

  chrome.storage.sync.get(DEFAULTS, (s) => {
    settings = { ...DEFAULTS, ...s };
    if (alive() && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get({ dictionaryEntries: [] }, (loc) => {
        dictionaryEntries = DictEngine
          ? DictEngine.mergeLegacyAndRichEntries(settings.dictionary, loc && loc.dictionaryEntries)
          : (Array.isArray(loc && loc.dictionaryEntries) ? loc.dictionaryEntries : []);
        applyOverlayTheme();
        maybeActivateFocused();
      });
    } else {
      applyOverlayTheme();
      maybeActivateFocused();
    }
  });
})();
