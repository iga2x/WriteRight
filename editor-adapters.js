// WriteRight — Universal Website-Independent Editor Detection & Adapter Architecture
// Supports standard <textarea>, <input type="text|search">, contenteditable, role="textbox",
// ARIA editors, open Shadow DOM, same-origin iframes, and React/Vue/Angular/Svelte controlled fields.
// Zero hardcoded website lists; generic adapters first.
((root) => {
  'use strict';

  const CODE_EDITOR_SEL = '.CodeMirror,.cm-editor,.monaco-editor,.ace_editor';
  const GOOGLE_DOCS_SEL = '.docs-texteventtarget-iframe,.kix-appview-editor,.kix-canvas-tile-content';
  const OPT_OUT_SEL = '[data-gramm="false"],[data-writeright="off"]';
  const SENSITIVE_INPUT_RE = /user|email|login|url|code|zip|postal|phone|tel|captcha|otp|pass|credit|card|cvv|ssn/i;
  const NON_TEXT_INPUT_TYPES = new Set([
    'password', 'hidden', 'checkbox', 'radio', 'submit', 'button', 'reset',
    'file', 'image', 'range', 'color', 'date', 'datetime-local', 'month',
    'week', 'time', 'number', 'email', 'url', 'tel',
  ]);
  const BLOCK_RE = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE|TR|UL|OL|SECTION|ARTICLE|HEADER|FOOTER|TABLE|FIGURE|DD|DT)$/;
  const SKIP_RE = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|IMG|VIDEO|AUDIO|CANVAS|IFRAME)$/;

  const MIRROR_PROPS = [
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'fontFamily',
    'fontFeatureSettings', 'fontKerning', 'fontVariantLigatures', 'lineHeight',
    'textAlign', 'textTransform', 'textIndent', 'textRendering',
    'letterSpacing', 'wordSpacing', 'tabSize', 'wordBreak', 'direction',
  ];

  function isBrowserInternalUrl(urlStr) {
    if (typeof urlStr !== 'string' || !urlStr) return false;
    return /^(chrome|edge|brave|about|chrome-search|devtools|view-source):/i.test(urlStr);
  }

  function safeClosest(el, sel) {
    if (!el || typeof el.closest !== 'function') return null;
    try { return el.closest(sel); } catch { return null; }
  }

  function isAriaReadOnlyOrDisabled(el) {
    if (!el || typeof el.getAttribute !== 'function') return false;
    return (
      el.getAttribute('aria-readonly') === 'true' ||
      el.getAttribute('aria-disabled') === 'true' ||
      el.hasAttribute && el.hasAttribute('disabled')
    );
  }

  // Classify any focused DOM element with an honest reason if unsupported
  function classifyElement(t, uiHost = null) {
    if (!t || t.nodeType !== 1) return { supported: false, kind: 'none', reason: '' };
    if (uiHost && t === uiHost) return { supported: false, kind: 'overlay', reason: '' };

    if (safeClosest(t, OPT_OUT_SEL)) {
      return { supported: false, kind: 'unsupported', reason: 'Field opted out of grammar checking.' };
    }
    if (safeClosest(t, GOOGLE_DOCS_SEL)) {
      return { supported: false, kind: 'unsupported', reason: 'Google Docs uses canvas rendering and is not supported as a standard DOM editor.' };
    }
    if (safeClosest(t, CODE_EDITOR_SEL)) {
      return { supported: false, kind: 'unsupported', reason: 'Code editors are skipped to avoid interfering with code.' };
    }

    const tag = (t.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA') {
      if (t.readOnly || t.disabled || isAriaReadOnlyOrDisabled(t)) {
        return { supported: false, kind: 'unsupported', reason: 'Read-only or disabled field.' };
      }
      return { supported: true, kind: 'textarea', root: t, minChars: 3 };
    }

    if (tag === 'INPUT') {
      if (t.readOnly || t.disabled || isAriaReadOnlyOrDisabled(t)) {
        return { supported: false, kind: 'unsupported', reason: 'Read-only or disabled field.' };
      }
      const type = ((t.getAttribute && t.getAttribute('type')) || 'text').toLowerCase();
      if (NON_TEXT_INPUT_TYPES.has(type)) {
        return { supported: false, kind: 'unsupported', reason: `Input type "${type}" is skipped for privacy and safety.` };
      }
      if (type !== 'text' && type !== 'search') {
        return { supported: false, kind: 'unsupported', reason: `Input type "${type}" is not a writing field.` };
      }
      const hint = `${t.name || ''} ${t.id || ''} ${(t.getAttribute && t.getAttribute('autocomplete')) || ''} ${t.placeholder || ''}`;
      if (SENSITIVE_INPUT_RE.test(hint)) {
        return { supported: false, kind: 'unsupported', reason: 'Sensitive or non-writing input skipped.' };
      }
      if (type === 'search') {
        // Allow search inputs only for longer multi-word writing/prompts (avoid intrusive checks on short keywords)
        return { supported: true, kind: 'search', root: t, minChars: 15 };
      }
      return { supported: true, kind: 'input', root: t, minChars: 3 };
    }

    // Contenteditable and ARIA role="textbox" editors
    const role = ((t.getAttribute && t.getAttribute('role')) || '').toLowerCase();
    const ceAttr = ((t.getAttribute && t.getAttribute('contenteditable')) || '').toLowerCase();
    const isEditable =
      !!t.isContentEditable ||
      ceAttr === 'true' ||
      ceAttr === 'plaintext-only' ||
      (t.getAttribute && t.getAttribute('contenteditable') === '');

    if (isEditable) {
      if (isAriaReadOnlyOrDisabled(t)) {
        return { supported: false, kind: 'unsupported', reason: 'Read-only or disabled editor.' };
      }
      let n = t;
      const body = typeof document !== 'undefined' ? document.body : null;
      const docEl = typeof document !== 'undefined' ? document.documentElement : null;
      while (
        n !== body &&
        n.parentElement &&
        n.parentElement !== docEl &&
        n.parentElement.isContentEditable
      ) {
        n = n.parentElement;
      }
      if (isAriaReadOnlyOrDisabled(n)) {
        return { supported: false, kind: 'unsupported', reason: 'Read-only or disabled editor.' };
      }
      const rootRole = ((n.getAttribute && n.getAttribute('role')) || role || '').toLowerCase();
      return {
        supported: true,
        kind: rootRole === 'textbox' ? 'aria-textbox' : 'contenteditable',
        root: n,
        minChars: 3,
      };
    }

    // Non-editable role="textbox" (e.g., custom canvas/virtualized editor without contenteditable)
    if (role === 'textbox') {
      return { supported: false, kind: 'unsupported', reason: 'Custom non-DOM textbox is not directly editable.' };
    }

    return { supported: false, kind: 'none', reason: '' };
  }

  // Framework-safe value update using standard DOM prototype setter + input/change events
  // Works with React, Vue, Angular, Svelte, and vanilla JS without touching framework internals.
  function setNativeControlValue(el, nextValue) {
    try {
      const proto =
        el.tagName === 'TEXTAREA' && typeof HTMLTextAreaElement !== 'undefined'
          ? HTMLTextAreaElement.prototype
          : el.tagName === 'INPUT' && typeof HTMLInputElement !== 'undefined'
            ? HTMLInputElement.prototype
            : null;
      const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (desc && typeof desc.set === 'function') {
        desc.set.call(el, nextValue);
      } else {
        el.value = nextValue;
      }
    } catch {
      el.value = nextValue;
    }
  }

  function dispatchFrameworkEvents(el, text) {
    try {
      const InputEvt = typeof InputEvent !== 'undefined' ? InputEvent : Event;
      el.dispatchEvent(new InputEvt('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: text }));
    } catch {
      try { el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); } catch { /* ignore */ }
    }
    try {
      el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    } catch { /* ignore */ }
  }

  // ------------------------------------------------ Generic TextInputAdapter
  class TextInputAdapter {
    constructor(el, { kind = 'textarea', minChars = 3, getMirror } = {}) {
      this.el = el;
      this.kind = kind;
      this.minChars = minChars;
      this.single = el.tagName === 'INPUT';
      this.getMirror = getMirror;
    }
    isConnected() { return !!this.el && !!this.el.isConnected; }
    getText() { return typeof this.el.value === 'string' ? this.el.value : ''; }
    getSelection() {
      const s = typeof this.el.selectionStart === 'number' ? this.el.selectionStart : 0;
      const e = typeof this.el.selectionEnd === 'number' ? this.el.selectionEnd : s;
      return { start: s, end: e, direction: this.el.selectionDirection || 'none' };
    }
    setSelection(start, end, dir = 'none') {
      if (typeof this.el.setSelectionRange === 'function') {
        const max = this.getText().length;
        this.el.setSelectionRange(
          Math.max(0, Math.min(start, max)),
          Math.max(0, Math.min(end, max)),
          dir
        );
      }
    }
    clip() {
      const el = this.el;
      const r = el.getBoundingClientRect();
      const left = r.left + (el.clientLeft || 0);
      const top = r.top + (el.clientTop || 0);
      return { left, top, right: left + (el.clientWidth || r.width), bottom: top + (el.clientHeight || r.height) };
    }
    measure(matches) {
      if (!matches.length) return [];
      const m = this.getMirror ? this.getMirror() : null;
      if (!m) return matches.map(() => []);
      const el = this.el;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const st = m.style;
      st.cssText = '';
      for (const p of MIRROR_PROPS) st[p] = cs[p];
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const innerH = Math.max(0, (el.clientHeight || r.height) - padY);
      Object.assign(st, {
        position: 'fixed',
        left: r.left + 'px',
        top: r.top + 'px',
        margin: '0',
        visibility: 'hidden',
        overflow: 'hidden',
        boxSizing: 'content-box',
        borderColor: 'transparent',
        width: Math.max(0, (el.clientWidth || r.width) - padX) + 'px',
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

      const text = this.getText();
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
      m.scrollTop = el.scrollTop || 0;
      m.scrollLeft = el.scrollLeft || 0;
      const out = spans.map((s) => (s ? Array.from(s.getClientRects()) : []));
      m.textContent = '';
      return out;
    }
    replace(start, end, text) {
      const el = this.el;
      const before = this.getText();
      const expected = before.slice(0, start) + text + before.slice(end);
      const prev = this.getSelection();
      const delta = text.length - (end - start);

      if (typeof el.focus === 'function') el.focus();
      this.setSelection(start, end);
      let ok = false;
      try {
        ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
      } catch { ok = false; }
      if ((!ok || this.getText() !== expected) && this.getText() === before) {
        setNativeControlValue(el, expected);
        dispatchFrameworkEvents(el, text);
      }
      if (this.getText() === before) return false;

      // Preserve prior cursor/selection when it was outside the replaced range
      if (prev.end <= start) {
        this.setSelection(prev.start, prev.end, prev.direction);
      } else if (prev.start >= end) {
        this.setSelection(prev.start + delta, prev.end + delta, prev.direction);
      } else {
        const caret = start + text.length;
        this.setSelection(caret, caret);
      }
      return true;
    }
    destroy() {}
  }

  // ------------------------------------------------ Generic RichTextAdapter
  class RichTextAdapter {
    constructor(el, { kind = 'contenteditable', minChars = 3 } = {}) {
      this.el = el;
      this.kind = kind;
      this.minChars = minChars;
      this.segs = [];
    }
    isConnected() { return !!this.el && !!this.el.isConnected; }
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
        const prev = textNode.previousSibling;
        const next = textNode.nextSibling;
        const atBoundary = !prev || !next;
        const adjacentBlock = isBlockEl(prev) || isBlockEl(next);
        return adjacentBlock || (atBoundary && /[\r\n]/.test(val));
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
            if (c.getAttribute && c.getAttribute('contenteditable') === 'false') {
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
    getText() { return this.build(); }
    getSelection() {
      try {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return { start: 0, end: 0, text: '' };
        const txt = sel.toString();
        const full = this.build();
        const idx = txt ? full.indexOf(txt) : -1;
        return idx >= 0 ? { start: idx, end: idx + txt.length, text: txt } : { start: 0, end: 0, text: '' };
      } catch {
        return { start: 0, end: 0, text: '' };
      }
    }
    setSelection() {}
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
      const vw = typeof innerWidth === 'number' ? innerWidth : 1280;
      const vh = typeof innerHeight === 'number' ? innerHeight : 800;
      return {
        left: Math.max(r.left, 0),
        top: Math.max(r.top, 0),
        right: Math.min(r.right, vw),
        bottom: Math.min(r.bottom, vh),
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
      if (typeof this.el.focus === 'function') this.el.focus();
      try {
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } catch { /* ignore */ }
      let ok = false;
      try {
        ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
      } catch { ok = false; }
      if (!ok) {
        // Preserve parent inline formatting (<b>, <i>, <a>, <span>) for single-node edits
        if (range.startContainer === range.endContainer && range.startContainer.nodeType === 3) {
          range.startContainer.replaceData(range.startOffset, range.endOffset - range.startOffset, text);
        } else {
          range.deleteContents();
          if (text) range.insertNode(document.createTextNode(text));
        }
        dispatchFrameworkEvents(this.el, text);
      }
      return this.build() !== before;
    }
    destroy() { this.segs = []; }
  }

  function createEditorAdapter(el, info = {}, helpers = {}) {
    const kind = info.kind || (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' ? 'textarea' : 'contenteditable');
    const minChars = typeof info.minChars === 'number' ? info.minChars : 3;
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      return new TextInputAdapter(el, { kind, minChars, getMirror: helpers.getMirror });
    }
    return new RichTextAdapter(el, { kind, minChars });
  }

  const api = {
    isBrowserInternalUrl,
    classifyElement,
    setNativeControlValue,
    dispatchFrameworkEvents,
    TextInputAdapter,
    RichTextAdapter,
    createEditorAdapter,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightAdapters = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
