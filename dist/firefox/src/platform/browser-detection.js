// WriteRight — Cross-Browser Detection Helper
// Identifies Chromium variants, Firefox, and Safari using runtime signals without brittle assumptions.
((root) => {
  'use strict';

  function detectBrowser(env = {}) {
    const ua = typeof env.userAgent === 'string'
      ? env.userAgent
      : (typeof navigator !== 'undefined' && navigator.userAgent ? navigator.userAgent : '');
    const isBraveApi = typeof env.isBrave === 'boolean'
      ? env.isBrave
      : !!(typeof navigator !== 'undefined' && navigator.brave && typeof navigator.brave.isBrave === 'function');
    const runtimeUrl = typeof env.runtimeUrl === 'string'
      ? env.runtimeUrl
      : (() => {
          try {
            const api = (root && (root.browser || root.chrome)) || null;
            return api && api.runtime && typeof api.runtime.getURL === 'function' ? api.runtime.getURL('') : '';
          } catch { return ''; }
        })();

    if (/^moz-extension:/i.test(runtimeUrl) || /Firefox\//i.test(ua)) {
      return { id: 'firefox', family: 'gecko', name: 'Mozilla Firefox' };
    }
    if (/^safari-web-extension:/i.test(runtimeUrl) || (/Safari\//i.test(ua) && !/Chrome|Chromium|Edg|OPR|Vivaldi/i.test(ua))) {
      return { id: 'safari', family: 'webkit', name: 'Apple Safari' };
    }
    if (/Edg\//i.test(ua)) {
      return { id: 'edge', family: 'chromium', name: 'Microsoft Edge' };
    }
    if (/OPR\//i.test(ua) || /Opera/i.test(ua)) {
      return { id: 'opera', family: 'chromium', name: 'Opera' };
    }
    if (/Vivaldi\//i.test(ua)) {
      return { id: 'vivaldi', family: 'chromium', name: 'Vivaldi' };
    }
    if (isBraveApi || /Brave/i.test(ua)) {
      return { id: 'brave', family: 'chromium', name: 'Brave' };
    }
    if (/Chrome\//i.test(ua) || /^chrome-extension:/i.test(runtimeUrl)) {
      return { id: 'chrome', family: 'chromium', name: 'Google Chrome' };
    }
    return { id: 'unknown', family: 'unknown', name: 'Unknown Browser' };
  }

  const api = { detectBrowser };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightPlatform = root.WriteRightPlatform || {};
    root.WriteRightPlatform.detection = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
