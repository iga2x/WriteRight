// WriteRight — Universal Editor Classifier & Rich-Text Engine Detector
// Classifies DOM elements into semantic writing categories without relying on brittle website hacks.
((root) => {
  'use strict';

  const CODE_EDITOR_SEL = '.CodeMirror,.cm-editor,.monaco-editor,.ace_editor';
  const CANVAS_DOC_SEL = '.docs-texteventtarget-iframe,.kix-appview-editor,.kix-canvas-tile-content,.WACViewPanel,.OutlineElement';
  const OPT_OUT_SEL = '[data-gramm="false"],[data-writeright="off"]';
  const NAV_SEARCH_SEL = 'nav,header,[role="search"],[role="navigation"],[role="banner"]';
  const SENSITIVE_INPUT_RE = /user|email|login|url|code|zip|postal|phone|tel|captcha|otp|pass|credit|card|cvv|ssn|token|secret|auth|pin|2fa|mfa/i;
  const NON_TEXT_INPUT_TYPES = new Set([
    'password', 'hidden', 'checkbox', 'radio', 'submit', 'button', 'reset',
    'file', 'image', 'range', 'color', 'date', 'datetime-local', 'month',
    'week', 'time', 'number', 'email', 'url', 'tel',
  ]);

  function isBrowserInternalUrl(urlStr) {
    if (typeof urlStr !== 'string' || !urlStr) return false;
    return /^(chrome|edge|brave|about|chrome-search|devtools|view-source):/i.test(urlStr);
  }

  function safeClosest(el, sel) {
    if (!el || typeof el.closest !== 'function') return null;
    try { return el.closest(sel); } catch { return null; }
  }

  function safeAttr(el, name) {
    if (!el || typeof el.getAttribute !== 'function') return '';
    return String(el.getAttribute(name) || '');
  }

  function isAriaReadOnlyOrDisabled(el) {
    if (!el || typeof el.getAttribute !== 'function') return false;
    return (
      el.getAttribute('aria-readonly') === 'true' ||
      el.getAttribute('aria-disabled') === 'true' ||
      (typeof el.hasAttribute === 'function' && el.hasAttribute('disabled'))
    );
  }

  // Detect well-known rich-text editor engines using public DOM attributes/classes (no hashed classes)
  function detectRichTextEngine(el) {
    if (!el || el.nodeType !== 1) return null;
    if (safeClosest(el, '[data-lexical-editor="true"],[data-lexical-text="true"]')) {
      return { engine: 'lexical', virtualized: true, safeReplace: 'execCommand' };
    }
    if (safeClosest(el, '[data-slate-editor="true"]')) {
      return { engine: 'slate', virtualized: true, safeReplace: 'execCommand' };
    }
    if (safeClosest(el, '.ProseMirror,.tiptap')) {
      return { engine: 'prosemirror', virtualized: true, safeReplace: 'execCommand' };
    }
    if (safeClosest(el, '.ql-editor')) {
      return { engine: 'quill', virtualized: false, safeReplace: 'execCommand' };
    }
    if (safeClosest(el, '.ck-editor__editable,.cke_editable')) {
      return { engine: 'ckeditor', virtualized: true, safeReplace: 'execCommand' };
    }
    if (safeClosest(el, '.mce-content-body,[data-mce-bogus]')) {
      return { engine: 'tinymce', virtualized: false, safeReplace: 'execCommand' };
    }
    if (safeClosest(el, '.public-DraftEditor-content')) {
      return { engine: 'draftjs', virtualized: true, safeReplace: 'execCommand' };
    }
    return null;
  }

  // Semantic 10-category classification based on public ARIA/HTML signals (website-independent)
  function inferSemanticCategory(el, baseKind, richInfo) {
    const labelHint = `${safeAttr(el, 'aria-label')} ${safeAttr(el, 'placeholder')} ${el.placeholder || ''} ${safeAttr(el, 'data-placeholder')} ${el.name || ''} ${el.id || ''}`.toLowerCase();
    if (baseKind === 'search') return 'search-input';
    if (/\b(ask|prompt|message chatgpt|message claude|enter a prompt|ask anything|chat with ai)\b/i.test(labelHint)) {
      return 'ai-chat-input';
    }
    if (/\b(message body|email body|compose|reply to email|subject)\b/i.test(labelHint)) {
      return 'email-composer';
    }
    if (/\b(write a comment|add a comment|leave a reply|comment)\b/i.test(labelHint)) {
      return 'comment-editor';
    }
    if (/\b(what'?s on your mind|what is happening|start a post|create a post|share an update|post)\b/i.test(labelHint)) {
      return 'social-composer';
    }
    if (/\b(type a message|send a message|message #|write a message|chat)\b/i.test(labelHint)) {
      return 'messaging-editor';
    }
    if (/\b(document|page content|untitled|heading|notes)\b/i.test(labelHint)) {
      return 'document-editor';
    }
    if (richInfo || baseKind === 'contenteditable' || baseKind === 'aria-textbox') {
      return 'rich-text-editor';
    }
    if (baseKind === 'textarea' || baseKind === 'input') {
      return 'standard-text-input';
    }
    return 'unknown-editable';
  }

  function classifyElement(t, uiHost = null) {
    if (!t || t.nodeType !== 1) return { supported: false, kind: 'none', category: 'none', reason: '' };
    if (uiHost && t === uiHost) return { supported: false, kind: 'overlay', category: 'none', reason: '' };

    if (safeClosest(t, OPT_OUT_SEL)) {
      return { supported: false, kind: 'unsupported', category: 'unknown-editable', reason: 'Field opted out of grammar checking.' };
    }
    if (safeClosest(t, CANVAS_DOC_SEL)) {
      return {
        supported: false,
        kind: 'unsupported',
        category: 'document-editor',
        reason: 'Canvas-based document editors (such as Google Docs or Word Online) require dedicated compatibility support.',
      };
    }
    if (safeClosest(t, CODE_EDITOR_SEL)) {
      return {
        supported: false,
        kind: 'unsupported',
        category: 'unknown-editable',
        reason: 'Code editors (CodeMirror, Monaco, Ace) are skipped to avoid interfering with code.',
      };
    }

    const tag = (t.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA') {
      if (t.readOnly || t.disabled || isAriaReadOnlyOrDisabled(t)) {
        return { supported: false, kind: 'unsupported', category: 'standard-text-input', reason: 'Read-only or disabled field.' };
      }
      const category = inferSemanticCategory(t, 'textarea', null);
      return { supported: true, kind: 'textarea', category, root: t, minChars: 3, richEngine: null };
    }

    if (tag === 'INPUT') {
      if (t.readOnly || t.disabled || isAriaReadOnlyOrDisabled(t)) {
        return { supported: false, kind: 'unsupported', category: 'standard-text-input', reason: 'Read-only or disabled field.' };
      }
      const type = (safeAttr(t, 'type') || 'text').toLowerCase();
      if (NON_TEXT_INPUT_TYPES.has(type)) {
        return {
          supported: false,
          kind: 'unsupported',
          category: 'unknown-editable',
          reason: `Input type "${type}" is skipped for privacy and safety.`,
        };
      }
      if (type !== 'text' && type !== 'search') {
        return { supported: false, kind: 'unsupported', category: 'unknown-editable', reason: `Input type "${type}" is not a writing field.` };
      }
      const hint = `${t.name || ''} ${t.id || ''} ${safeAttr(t, 'autocomplete')} ${t.placeholder || ''}`;
      if (SENSITIVE_INPUT_RE.test(hint)) {
        return { supported: false, kind: 'unsupported', category: 'unknown-editable', reason: 'Sensitive or non-writing input skipped.' };
      }
      if (type === 'search') {
        // Skip navigation/header search bars by default to avoid intrusive checks on site search
        if (safeClosest(t, NAV_SEARCH_SEL) || safeAttr(t, 'role').toLowerCase() === 'combobox') {
          return {
            supported: false,
            kind: 'unsupported',
            category: 'search-input',
            reason: 'Navigation search box skipped by default.',
          };
        }
        return { supported: true, kind: 'search', category: 'search-input', root: t, minChars: 15, richEngine: null };
      }
      const category = inferSemanticCategory(t, 'input', null);
      return { supported: true, kind: 'input', category, root: t, minChars: 3, richEngine: null };
    }

    // Contenteditable, ARIA role="textbox", and aria-multiline="true" editors
    const role = safeAttr(t, 'role').toLowerCase();
    const ariaMultiline = safeAttr(t, 'aria-multiline').toLowerCase() === 'true';
    const ceAttr = safeAttr(t, 'contenteditable').toLowerCase();
    const isEditable =
      !!t.isContentEditable ||
      ceAttr === 'true' ||
      ceAttr === 'plaintext-only' ||
      (typeof t.getAttribute === 'function' && t.getAttribute('contenteditable') === '');

    if (isEditable) {
      if (isAriaReadOnlyOrDisabled(t)) {
        return { supported: false, kind: 'unsupported', category: 'rich-text-editor', reason: 'Read-only or disabled editor.' };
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
        return { supported: false, kind: 'unsupported', category: 'rich-text-editor', reason: 'Read-only or disabled editor.' };
      }
      const rootRole = (safeAttr(n, 'role') || role || '').toLowerCase();
      const richInfo = detectRichTextEngine(n);
      const kind = richInfo ? 'rich-text' : (rootRole === 'textbox' ? 'aria-textbox' : 'contenteditable');
      const category = inferSemanticCategory(n, kind, richInfo);
      return {
        supported: true,
        kind,
        category,
        root: n,
        minChars: 3,
        richEngine: richInfo ? richInfo.engine : null,
        virtualized: !!(richInfo && richInfo.virtualized),
      };
    }

    // Non-editable role="textbox" or aria-multiline="true" (e.g. custom canvas/virtualized surface)
    if (role === 'textbox' || ariaMultiline) {
      return {
        supported: false,
        kind: 'unsupported',
        category: 'unknown-editable',
        reason: 'This editor requires additional compatibility support (non-DOM editable surface).',
      };
    }

    return { supported: false, kind: 'none', category: 'none', reason: '' };
  }

  const api = {
    isBrowserInternalUrl,
    detectRichTextEngine,
    inferSemanticCategory,
    classifyElement,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEditors = root.WriteRightEditors || {};
    root.WriteRightEditors.classifier = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
