// WriteRight — Universal Website-Independent Editor Adapter Facade
// Delegates to modular src/editors/* modules in both Chrome MV3 content scripts and Node.js.
// Preserves full backward compatibility with globalThis.WriteRightAdapters.
((root) => {
  'use strict';

  function loadModule(globalKey, relPath) {
    if (root && root.WriteRightEditors && root.WriteRightEditors[globalKey]) {
      return root.WriteRightEditors[globalKey];
    }
    if (typeof require === 'function') {
      return require(relPath);
    }
    return null;
  }

  const fw = loadModule('framework', './src/editors/framework-adapter.js') || {};
  const clf = loadModule('classifier', './src/editors/editor-classifier.js') || {};
  const ta = loadModule('textarea', './src/editors/textarea-adapter.js') || {};
  const ce = loadModule('contenteditable', './src/editors/contenteditable-adapter.js') || {};
  const sd = loadModule('shadowDom', './src/editors/shadow-dom-adapter.js') || {};
  const ifr = loadModule('iframe', './src/editors/iframe-adapter.js') || {};
  const reg = loadModule('registry', './src/editors/editor-registry.js') || {};
  const lc = loadModule('lifecycle', './src/editors/editor-lifecycle.js') || {};

  function createEditorAdapter(el, info, opts = {}) {
    if (typeof reg.resolveAdapter === 'function') {
      return reg.resolveAdapter(el, info, opts);
    }
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      return new ta.TextareaAdapter(el, {
        kind: (info && info.kind) || (tag === 'INPUT' ? 'input' : 'textarea'),
        category: (info && info.category) || 'standard-text-input',
        minChars: (info && info.minChars) || 3,
        getMirror: opts.getMirror,
      });
    }
    return new ce.ContentEditableAdapter(el, {
      kind: (info && info.kind) || 'contenteditable',
      category: (info && info.category) || 'rich-text-editor',
      minChars: (info && info.minChars) || 3,
      richEngine: (info && info.richEngine) || null,
      virtualized: !!(info && info.virtualized),
    });
  }

  const api = {
    isBrowserInternalUrl: clf.isBrowserInternalUrl,
    detectRichTextEngine: clf.detectRichTextEngine,
    inferSemanticCategory: clf.inferSemanticCategory,
    classifyElement: clf.classifyElement,
    setNativeControlValue: fw.setNativeControlValue,
    dispatchBeforeInput: fw.dispatchBeforeInput,
    dispatchFrameworkEvents: fw.dispatchFrameworkEvents,
    TextInputAdapter: ta.TextareaAdapter,
    RichTextAdapter: ce.ContentEditableAdapter,
    deepActiveElement: sd.deepActiveElement,
    isInsideShadowRoot: sd.isInsideShadowRoot,
    inspectIframe: ifr.inspectIframe,
    findFocusedIframeElement: ifr.findFocusedIframeElement,
    registerSiteAdapter: reg.registerSiteAdapter,
    unregisterSiteAdapter: reg.unregisterSiteAdapter,
    listSiteAdapters: reg.listSiteAdapters,
    EditorLifecycle: lc.EditorLifecycle,
    createEditorAdapter,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightAdapters = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
