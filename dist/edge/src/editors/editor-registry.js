// WriteRight — Universal Editor Adapter Registry (Generic-First + Optional Site Adapters)
// Generic adapters are ALWAYS the default. Optional site adapters are only consulted when
// explicitly registered for a specific editor that demonstrably requires custom handling.
((root) => {
  'use strict';

  const siteAdapters = new Map();

  function registerSiteAdapter(id, adapterDef) {
    if (!id || !adapterDef || typeof adapterDef.matches !== 'function' || typeof adapterDef.create !== 'function') {
      throw new Error('Site adapter must define id, matches(el, hostname), and create(el, info, opts).');
    }
    siteAdapters.set(id, adapterDef);
  }

  function unregisterSiteAdapter(id) {
    siteAdapters.delete(id);
  }

  function listSiteAdapters() {
    return [...siteAdapters.keys()];
  }

  function resolveAdapter(el, info, opts = {}) {
    const hostname = typeof opts.hostname === 'string'
      ? opts.hostname
      : (typeof location !== 'undefined' && location.hostname ? location.hostname : '');

    // Check optional site adapters only when registered (none hardcoded by default)
    for (const def of siteAdapters.values()) {
      try {
        if (def.matches(el, hostname, info)) {
          const custom = def.create(el, info, opts);
          if (custom) return custom;
        }
      } catch { /* fall back safely to generic adapter */ }
    }

    const editors = (root && root.WriteRightEditors) || {};
    const TextareaAdapter =
      (editors.textarea && editors.textarea.TextareaAdapter) ||
      (typeof require === 'function' ? require('./textarea-adapter.js').TextareaAdapter : null);
    const ContentEditableAdapter =
      (editors.contenteditable && editors.contenteditable.ContentEditableAdapter) ||
      (typeof require === 'function' ? require('./contenteditable-adapter.js').ContentEditableAdapter : null);

    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      return new TextareaAdapter(el, {
        kind: (info && info.kind) || (tag === 'INPUT' ? 'input' : 'textarea'),
        category: (info && info.category) || 'standard-text-input',
        minChars: (info && info.minChars) || 3,
        getMirror: opts.getMirror,
      });
    }
    return new ContentEditableAdapter(el, {
      kind: (info && info.kind) || 'contenteditable',
      category: (info && info.category) || 'rich-text-editor',
      minChars: (info && info.minChars) || 3,
      richEngine: (info && info.richEngine) || null,
      virtualized: !!(info && info.virtualized),
    });
  }

  const api = {
    registerSiteAdapter,
    unregisterSiteAdapter,
    listSiteAdapters,
    resolveAdapter,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEditors = root.WriteRightEditors || {};
    root.WriteRightEditors.registry = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
