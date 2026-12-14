// WriteRight — Unified WebExtensions Browser API Layer
// Prefers globalThis.browser (Promise-native) with safe globalThis.chrome fallback,
// normalizing Promise-based and callback-based WebExtension APIs cleanly.
((root) => {
  'use strict';

  function getRawApi(customRoot) {
    const r = customRoot || root || (typeof globalThis !== 'undefined' ? globalThis : {});
    if (r.browser && r.browser.runtime) return r.browser;
    if (r.chrome && r.chrome.runtime) return r.chrome;
    return r.browser || r.chrome || null;
  }

  // Calls a WebExtension API method supporting BOTH Promise-returning (Firefox browser.*)
  // and callback-based (Chrome chrome.*) implementations, normalizing runtime.lastError.
  function callApi(namespaceObj, methodName, args = [], rawApi = null) {
    const api = rawApi || getRawApi();
    if (!namespaceObj || typeof namespaceObj[methodName] !== 'function') {
      return Promise.reject(new Error(`Extension API "${methodName}" is unavailable in this browser.`));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err, val) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve(val);
      };

      const cb = (result) => {
        const lastErr = api && api.runtime && api.runtime.lastError;
        if (lastErr) {
          done(new Error(lastErr.message || String(lastErr)));
        } else {
          done(null, result);
        }
      };

      try {
        const ret = namespaceObj[methodName](...args, cb);
        if (ret && typeof ret.then === 'function') {
          ret.then((v) => done(null, v), (e) => done(e instanceof Error ? e : new Error(String(e))));
        }
      } catch (e) {
        // Some Promise-only mocks reject extra callback argument; retry without callback
        try {
          const ret2 = namespaceObj[methodName](...args);
          if (ret2 && typeof ret2.then === 'function') {
            ret2.then((v) => done(null, v), (err) => done(err instanceof Error ? err : new Error(String(err))));
          } else {
            done(null, ret2);
          }
        } catch (e2) {
          done(e2 instanceof Error ? e2 : new Error(String(e2)));
        }
      }
    });
  }

  const api = {
    getRawApi,
    callApi,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightPlatform = root.WriteRightPlatform || {};
    root.WriteRightPlatform.api = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
