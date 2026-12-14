// WriteRight — Cross-Browser Storage, Messaging, Tabs, Permissions & Platform Config Adapters
// Provides consistent Promise-based adapters across Chrome, Edge, Brave, Opera, Vivaldi, and Firefox.
((root) => {
  'use strict';

  function getCore() {
    if (root && root.WriteRightPlatform && root.WriteRightPlatform.api) {
      return root.WriteRightPlatform.api;
    }
    if (typeof require === 'function') {
      return require('./browser-api.js');
    }
    return { getRawApi: () => null, callApi: () => Promise.reject(new Error('Platform API unavailable')) };
  }

  const PLATFORM_CONFIG = {
    chrome: { label: 'Google Chrome', family: 'chromium', manifestVersion: 3, backgroundType: 'service_worker', supportsSessionStorage: true },
    edge: { label: 'Microsoft Edge', family: 'chromium', manifestVersion: 3, backgroundType: 'service_worker', supportsSessionStorage: true },
    brave: { label: 'Brave', family: 'chromium', manifestVersion: 3, backgroundType: 'service_worker', supportsSessionStorage: true },
    opera: { label: 'Opera', family: 'chromium', manifestVersion: 3, backgroundType: 'service_worker', supportsSessionStorage: true },
    vivaldi: { label: 'Vivaldi', family: 'chromium', manifestVersion: 3, backgroundType: 'service_worker', supportsSessionStorage: true },
    firefox: { label: 'Mozilla Firefox', family: 'gecko', manifestVersion: 3, backgroundType: 'scripts', supportsSessionStorage: true, geckoMinVersion: '115.0' },
    safari: { label: 'Apple Safari', family: 'webkit', manifestVersion: 3, backgroundType: 'service_worker', supportsSessionStorage: false, requiresXcode: true },
  };

  const INTERNAL_URL_RE = /^(chrome|edge|brave|opera|vivaldi|about|devtools|view-source|moz-extension|chrome-extension|safari-web-extension):/i;

  function isProtectedBrowserUrl(urlStr) {
    if (typeof urlStr !== 'string' || !urlStr) return false;
    return (
      INTERNAL_URL_RE.test(urlStr) ||
      /chromewebstore\.google\.com|chrome\.google\.com\/webstore|addons\.mozilla\.org|microsoftedge\.microsoft\.com\/addons/i.test(urlStr)
    );
  }

  function createStorageAdapter(customApi = null) {
    const core = getCore();
    const raw = () => customApi || core.getRawApi();
    const getArea = (area) => {
      const api = raw();
      return api && api.storage && api.storage[area] ? api.storage[area] : null;
    };
    return {
      async get(area, keys) {
        const a = getArea(area);
        if (!a) return typeof keys === 'object' && keys && !Array.isArray(keys) ? { ...keys } : {};
        return core.callApi(a, 'get', [keys], raw());
      },
      async set(area, items) {
        const a = getArea(area);
        if (!a) return;
        await core.callApi(a, 'set', [items], raw());
      },
      async remove(area, keys) {
        const a = getArea(area);
        if (!a) return;
        await core.callApi(a, 'remove', [keys], raw());
      },
      onChanged(handler) {
        const api = raw();
        if (api && api.storage && api.storage.onChanged) {
          api.storage.onChanged.addListener(handler);
          return () => { try { api.storage.onChanged.removeListener(handler); } catch { /* ignore */ } };
        }
        return () => {};
      },
    };
  }

  function createMessagingAdapter(customApi = null) {
    const core = getCore();
    const raw = () => customApi || core.getRawApi();
    return {
      isAlive() {
        const api = raw();
        return !!(api && api.runtime && api.runtime.id);
      },
      getURL(path) {
        const api = raw();
        return api && api.runtime && typeof api.runtime.getURL === 'function' ? api.runtime.getURL(path) : path;
      },
      async sendMessage(message) {
        const api = raw();
        if (!api || !api.runtime) throw new Error('Extension runtime unavailable.');
        return core.callApi(api.runtime, 'sendMessage', [message], api);
      },
      onMessage(handler) {
        const api = raw();
        if (api && api.runtime && api.runtime.onMessage) {
          api.runtime.onMessage.addListener(handler);
          return () => { try { api.runtime.onMessage.removeListener(handler); } catch { /* ignore */ } };
        }
        return () => {};
      },
    };
  }

  function createTabsAdapter(customApi = null) {
    const core = getCore();
    const raw = () => customApi || core.getRawApi();
    return {
      async getActiveTab() {
        const api = raw();
        if (!api || !api.tabs) return null;
        const tabs = await core.callApi(api.tabs, 'query', [{ active: true, currentWindow: true }], api);
        return Array.isArray(tabs) && tabs.length ? tabs[0] : null;
      },
      async sendMessage(tabId, message) {
        const api = raw();
        if (!api || !api.tabs) throw new Error('Tabs API unavailable.');
        return core.callApi(api.tabs, 'sendMessage', [tabId, message], api);
      },
      async create(url) {
        const api = raw();
        if (!api || !api.tabs) throw new Error('Tabs API unavailable.');
        return core.callApi(api.tabs, 'create', [{ url }], api);
      },
    };
  }

  function createPermissionsAdapter(customApi = null) {
    const core = getCore();
    const raw = () => customApi || core.getRawApi();
    return {
      async requestOrigins(origins) {
        const api = raw();
        if (!api || !api.permissions) return false;
        const granted = await core.callApi(api.permissions, 'request', [{ origins }], api);
        return !!granted;
      },
      async containsOrigins(origins) {
        const api = raw();
        if (!api || !api.permissions) return false;
        const ok = await core.callApi(api.permissions, 'contains', [{ origins }], api);
        return !!ok;
      },
    };
  }

  const api = {
    PLATFORM_CONFIG,
    isProtectedBrowserUrl,
    createStorageAdapter,
    createMessagingAdapter,
    createTabsAdapter,
    createPermissionsAdapter,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightPlatform = root.WriteRightPlatform || {};
    root.WriteRightPlatform.adapters = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
