// WriteRight — Same-Origin Iframe Inspector & Cross-Origin Permission Boundary Helper
// Safely detects accessible same-origin iframe documents and reports cross-origin frames honestly.
((root) => {
  'use strict';

  function inspectIframe(iframeEl) {
    if (!iframeEl || (iframeEl.tagName || '').toUpperCase() !== 'IFRAME') {
      return { accessible: false, reason: 'Not an iframe element.' };
    }
    try {
      const doc = iframeEl.contentDocument || (iframeEl.contentWindow && iframeEl.contentWindow.document);
      if (!doc) {
        return { accessible: false, crossOrigin: true, reason: 'Frame permission required or cross-origin frame inaccessible.' };
      }
      // Accessing location.href throws SecurityError on cross-origin frames
      void doc.location.href;
      return { accessible: true, crossOrigin: false, document: doc, reason: '' };
    } catch {
      return { accessible: false, crossOrigin: true, reason: 'Frame permission required (cross-origin iframe).' };
    }
  }

  function findFocusedIframeElement(iframeEl) {
    const info = inspectIframe(iframeEl);
    if (!info.accessible || !info.document) return { ...info, element: null };
    return { ...info, element: info.document.activeElement || null };
  }

  const api = {
    inspectIframe,
    findFocusedIframeElement,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEditors = root.WriteRightEditors || {};
    root.WriteRightEditors.iframe = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
