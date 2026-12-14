// WriteRight — Generic ContentEditable & ARIA Textbox Adapter
// Preserves inline rich-text formatting (<b>, <i>, <a>) and dispatches framework-compatible events.
((root) => {
  'use strict';

  const BLOCK_RE = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE|TR|UL|OL|SECTION|ARTICLE|HEADER|FOOTER|TABLE|FIGURE|DD|DT)$/;
  const SKIP_RE = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|IMG|VIDEO|AUDIO|CANVAS|IFRAME)$/;

  function getFramework() {
    if (root && root.WriteRightEditors && root.WriteRightEditors.framework) {
      return root.WriteRightEditors.framework;
    }
    if (typeof require === 'function') {
      try { return require('./framework-adapter.js'); } catch { /* ignore */ }
    }
    return {
      dispatchFrameworkEvents: (el) => {
        try { el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); } catch { /* ignore */ }
      },
    };
  }

  class ContentEditableAdapter {
    constructor(el, { kind = 'contenteditable', category = 'rich-text-editor', minChars = 3, richEngine = null, virtualized = false } = {}) {
      this.el = el;
      this.kind = kind;
      this.category = category;
      this.minChars = minChars;
      this.richEngine = richEngine;
      this.virtualized = !!virtualized;
      this._listeners = [];
    }

    isConnected() { return !!this.el && !!this.el.isConnected; }
    supportsSafeReplace() { return true; }

    map() {
      const segs = [];
      let text = '';
      let needNL = false;
      const walk = (node) => {
        for (let c = node.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3) {
            const v = c.nodeValue || '';
            if (!v) continue;
            if (needNL && text.length) { text += '\n'; needNL = false; }
            segs.push({ node: c, start: text.length, end: text.length + v.length });
            text += v;
          } else if (c.nodeType === 1) {
            const tag = (c.tagName || '').toUpperCase();
            if (SKIP_RE.test(tag)) continue;
            if (tag === 'BR') { text += '\n'; needNL = false; continue; }
            const blk = BLOCK_RE.test(tag);
            if (blk && text.length && !text.endsWith('\n')) needNL = true;
            walk(c);
            if (blk && text.length && !text.endsWith('\n')) needNL = true;
          }
        }
      };
      walk(this.el);
      return { text, segs };
    }

    getText() { return this.map().text; }

    getSelection() {
      const { text } = this.map();
      if (typeof window === 'undefined' || !window.getSelection) return { start: 0, end: 0, text: '' };
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return { start: 0, end: 0, text: '' };
      const selText = sel.toString();
      if (!selText) return { start: 0, end: 0, text: '' };
      const idx = text.indexOf(selText);
      return idx >= 0 ? { start: idx, end: idx + selText.length, text: selText } : { start: 0, end: 0, text: '' };
    }

    clip() { return this.el.getBoundingClientRect(); }

    locate(segs, off, end) {
      if (!segs.length) return null;
      let a = null;
      let b = null;
      for (const s of segs) {
        if (!a && off <= s.end) a = { node: s.node, off: Math.max(0, off - s.start) };
        if (end <= s.end) { b = { node: s.node, off: Math.max(0, end - s.start) }; break; }
      }
      if (!a || !b) return null;
      const r = document.createRange();
      r.setStart(a.node, a.off);
      r.setEnd(b.node, b.off);
      return r;
    }

    measure(matches) {
      if (!matches.length) return [];
      const { segs } = this.map();
      return matches.map((m) => {
        const r = this.locate(segs, m.offset, m.offset + m.length);
        return r ? Array.from(r.getClientRects()) : [];
      });
    }

    replace(start, end, text) {
      const { text: beforeText, segs } = this.map();
      if (start < 0 || end < start || end > beforeText.length) return false;
      const expectedText = beforeText.slice(0, start) + text + beforeText.slice(end);
      const r = this.locate(segs, start, end);
      if (!r) return false;
      const fw = getFramework();
      if (typeof this.el.focus === 'function') this.el.focus();
      const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(r);
        // Notify virtualized editors (Lexical, Slate, ProseMirror) of the exact DOM Selection
        // before dispatching insertText so they do not insert at a stale internal caret.
        if (typeof document !== 'undefined' && typeof document.dispatchEvent === 'function') {
          try { document.dispatchEvent(new Event('selectionchange')); } catch { /* ignore */ }
        }
      }

      // Preferred path (especially for Lexical, Slate, ProseMirror, Quill, Draft.js):
      // execCommand('insertText') goes through the browser's native edit pipeline and preserves
      // inline formatting + editor undo history + framework reconciliation.
      if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
        try {
          const ok = document.execCommand('insertText', false, text);
          if (ok) {
            const actual = this.getText();
            if (actual === expectedText) {
              return true;
            }
            // Guard against virtualized editors inserting at a stale caret (e.g. "who am Iwho"):
            // roll back the corrupted mutation and fail honestly instead of reporting success.
            if (actual !== beforeText) {
              try { document.execCommand('undo'); } catch { /* ignore */ }
            }
            if (this.virtualized) return false;
          }
        } catch { /* fall back below */ }
      }

      // For virtualized editors where execCommand failed or mismatched, never corrupt DOM directly
      if (this.virtualized) {
        return false;
      }

      // Single-text-node in-place replacement preserves parent inline formatting (<b>, <i>, <a>)
      if (r.startContainer === r.endContainer && r.startContainer.nodeType === 3) {
        const node = r.startContainer;
        const len = r.endOffset - r.startOffset;
        if (typeof node.replaceData === 'function') {
          node.replaceData(r.startOffset, len, text);
        } else {
          const val = node.nodeValue || '';
          node.nodeValue = val.slice(0, r.startOffset) + text + val.slice(r.endOffset);
        }
        if (sel) {
          const caret = document.createRange();
          if (typeof caret.setStart === 'function') caret.setStart(node, r.startOffset + text.length);
          if (typeof caret.collapse === 'function') caret.collapse(true);
          sel.removeAllRanges();
          sel.addRange(caret);
        }
      } else {
        r.deleteContents();
        const tn = document.createTextNode(text);
        r.insertNode(tn);
        if (sel) {
          const caret = document.createRange();
          if (typeof caret.setStartAfter === 'function') caret.setStartAfter(tn);
          if (typeof caret.collapse === 'function') caret.collapse(true);
          sel.removeAllRanges();
          sel.addRange(caret);
        }
      }
      fw.dispatchFrameworkEvents(this.el, text);
      return this.getText() === expectedText;
    }

    replaceAllAtomic(expectedText) {
      const { text: beforeText } = this.map();
      if (typeof expectedText !== 'string' || !beforeText.length) return false;
      if (expectedText === beforeText) return true;
      return this.replace(0, beforeText.length, expectedText);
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

  const api = { ContentEditableAdapter };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEditors = root.WriteRightEditors || {};
    root.WriteRightEditors.contenteditable = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
