// WriteRight — Open Shadow DOM Traversal Helper
// Traverses accessible open shadow roots only; never claims access to closed shadow roots.
((root) => {
  'use strict';

  function deepActiveElement(startDoc, uiHost = null) {
    const doc = startDoc || (typeof document !== 'undefined' ? document : null);
    if (!doc) return null;
    let a = doc.activeElement;
    const seen = new Set();
    while (a && a.shadowRoot && a !== uiHost && !seen.has(a)) {
      seen.add(a);
      const inner = a.shadowRoot.activeElement;
      if (!inner || inner === a) break;
      a = inner;
    }
    return a;
  }

  function isInsideShadowRoot(el) {
    if (!el || typeof el.getRootNode !== 'function') return false;
    try {
      const r = el.getRootNode();
      return !!(r && r.host && r.nodeType === 11);
    } catch {
      return false;
    }
  }

  const api = {
    deepActiveElement,
    isInsideShadowRoot,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEditors = root.WriteRightEditors || {};
    root.WriteRightEditors.shadowDom = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
