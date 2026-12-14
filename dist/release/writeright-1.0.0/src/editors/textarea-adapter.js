// WriteRight — Generic Textarea & Text Input Adapter
// Supports <textarea>, <input type="text">, and <input type="search"> with framework-safe updates.
((root) => {
  'use strict';

  const MIRROR_PROPS = [
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'fontFamily',
    'fontFeatureSettings', 'fontKerning', 'fontVariantLigatures', 'lineHeight',
    'textAlign', 'textTransform', 'textIndent', 'textRendering',
    'letterSpacing', 'wordSpacing', 'tabSize', 'wordBreak', 'direction',
  ];

  function getFramework() {
    if (root && root.WriteRightEditors && root.WriteRightEditors.framework) {
      return root.WriteRightEditors.framework;
    }
    if (typeof require === 'function') {
      try { return require('./framework-adapter.js'); } catch { /* ignore */ }
    }
    return {
      setNativeControlValue: (el, v) => { el.value = v; },
      dispatchFrameworkEvents: (el) => {
        try { el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); } catch { /* ignore */ }
      },
    };
  }

  class TextareaAdapter {
    constructor(el, { kind = 'textarea', category = 'standard-text-input', minChars = 3, getMirror } = {}) {
      this.el = el;
      this.kind = kind;
      this.category = category;
      this.minChars = minChars;
      this.single = (el.tagName || '').toUpperCase() === 'INPUT';
      this.getMirror = getMirror;
      this._listeners = [];
    }

    isConnected() { return !!this.el && !!this.el.isConnected; }
    supportsSafeReplace() { return true; }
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
      const fw = getFramework();
      const val = this.getText();
      if (start < 0 || end < start || end > val.length) return false;
      const prevStart = typeof el.selectionStart === 'number' ? el.selectionStart : end;
      const prevEnd = typeof el.selectionEnd === 'number' ? el.selectionEnd : prevStart;
      const prevDir = el.selectionDirection || 'none';
      const delta = text.length - (end - start);

      const nextVal = val.slice(0, start) + text + val.slice(end);
      fw.setNativeControlValue(el, nextVal);
      if (typeof el.setSelectionRange === 'function') {
        const adjust = (pos) => {
          if (pos <= start) return pos;
          if (pos >= end) return pos + delta;
          return start + text.length;
        };
        const nextS = Math.max(0, Math.min(adjust(prevStart), nextVal.length));
        const nextE = Math.max(0, Math.min(adjust(prevEnd), nextVal.length));
        el.setSelectionRange(nextS, nextE, prevDir);
      }
      fw.dispatchFrameworkEvents(el, text);
      return this.getText() === nextVal;
    }

    replaceAllAtomic(expectedText) {
      const val = this.getText();
      if (typeof expectedText !== 'string') return false;
      if (expectedText === val) return true;
      return this.replace(0, val.length, expectedText);
    }

    onTextChange(handler) {
      if (!this.el || typeof this.el.addEventListener !== 'function') return () => {};
      const fn = (e) => handler(e);
      this.el.addEventListener('input', fn);
      this._listeners.push(['input', fn]);
      return () => {
        try { this.el.removeEventListener('input', fn); } catch { /* ignore */ }
      };
    }

    destroy() {
      for (const [ev, fn] of this._listeners) {
        try { this.el.removeEventListener(ev, fn); } catch { /* ignore */ }
      }
      this._listeners = [];
    }
  }

  const api = { TextareaAdapter };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEditors = root.WriteRightEditors || {};
    root.WriteRightEditors.textarea = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
