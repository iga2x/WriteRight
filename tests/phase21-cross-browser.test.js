'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Detection = require('../src/platform/browser-detection.js');
const BrowserApi = require('../src/platform/browser-api.js');
const Platform = require('../src/platform/platform-adapters.js');
const Builder = require('../scripts/build-browsers.js');

test('Phase 21: Browser detection accurately identifies Chrome, Edge, Brave, Opera, Vivaldi, Firefox, and Safari', () => {
  assert.equal(Detection.detectBrowser({ userAgent: 'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36' }).id, 'chrome');
  assert.equal(Detection.detectBrowser({ userAgent: 'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0' }).id, 'edge');
  assert.equal(Detection.detectBrowser({ userAgent: 'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36', isBrave: true }).id, 'brave');
  assert.equal(Detection.detectBrowser({ userAgent: 'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36 OPR/114.0.0.0' }).id, 'opera');
  assert.equal(Detection.detectBrowser({ userAgent: 'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36 Vivaldi/6.9' }).id, 'vivaldi');
  assert.equal(Detection.detectBrowser({ userAgent: 'Mozilla/5.0 Gecko/20100101 Firefox/131.0', runtimeUrl: 'moz-extension://abc/' }).id, 'firefox');
  assert.equal(Detection.detectBrowser({ userAgent: 'Mozilla/5.0 Version/18.0 Safari/605.1.15' }).id, 'safari');
});

test('Phase 21: Browser API layer normalizes both Promise-based (Firefox) and callback-based (Chrome) APIs + lastError', async () => {
  // Firefox Promise-style mock
  const firefoxMock = {
    runtime: {
      id: 'writeright@writeright.ext',
      getURL: (p) => `moz-extension://uuid/${p}`,
      sendMessage: async (msg) => ({ ok: true, echo: msg.type }),
    },
    permissions: {
      request: async () => true,
      contains: async () => true,
    },
    tabs: {
      query: async () => [{ id: 7, url: 'https://example.com' }],
      sendMessage: async (_id, msg) => ({ label: 'Site allowed', got: msg.type }),
      create: async ({ url }) => ({ id: 8, url }),
    },
    storage: {
      sync: {
        get: async (d) => ({ ...d, enabled: true }),
        set: async () => {},
        remove: async () => {},
      },
      local: {
        get: async (d) => ({ ...d, fixes: 42 }),
        set: async () => {},
        remove: async () => {},
      },
      // Simulate older browser without storage.session
      session: null,
    },
  };

  const fStorage = Platform.createStorageAdapter(firefoxMock);
  assert.equal((await fStorage.get('sync', { enabled: false })).enabled, true);
  assert.deepEqual(await fStorage.get('session', { cached: [] }), { cached: [] });

  const fMsg = Platform.createMessagingAdapter(firefoxMock);
  assert.equal(fMsg.isAlive(), true);
  assert.equal(fMsg.getURL('help.html'), 'moz-extension://uuid/help.html');
  assert.equal((await fMsg.sendMessage({ type: 'check' })).ok, true);

  const fTabs = Platform.createTabsAdapter(firefoxMock);
  assert.equal((await fTabs.getActiveTab()).id, 7);
  assert.equal((await fTabs.sendMessage(7, { type: 'getPageStatus' })).label, 'Site allowed');

  const fPerms = Platform.createPermissionsAdapter(firefoxMock);
  assert.equal(await fPerms.requestOrigins(['https://api.groq.com/*']), true);

  // Chrome callback-style mock with runtime.lastError propagation
  const chromeMock = {
    runtime: {
      id: 'chrome-ext-id',
      lastError: null,
      sendMessage(msg, cb) {
        if (msg.fail) {
          this.lastError = { message: 'Receiving end does not exist' };
          cb(undefined);
          this.lastError = null;
        } else {
          cb({ ok: true });
        }
      },
    },
    permissions: {
      request(_opts, cb) { cb(false); },
    },
  };

  const cMsg = Platform.createMessagingAdapter(chromeMock);
  assert.equal((await cMsg.sendMessage({ type: 'ping' })).ok, true);
  await assert.rejects(() => cMsg.sendMessage({ fail: true }), /Receiving end does not exist/);

  const cPerms = Platform.createPermissionsAdapter(chromeMock);
  assert.equal(await cPerms.requestOrigins(['https://example.com/*']), false);
  void BrowserApi;
});

test('Phase 21: Protected browser URL detection covers Chromium, Firefox, and Safari internal pages', () => {
  for (const u of [
    'chrome://extensions',
    'edge://settings',
    'brave://settings',
    'opera://extensions',
    'vivaldi://settings',
    'about:debugging',
    'moz-extension://1234/popup.html',
    'https://addons.mozilla.org/en-US/firefox/',
    'https://chromewebstore.google.com/detail/xyz',
    'https://microsoftedge.microsoft.com/addons/detail/xyz',
  ]) {
    assert.equal(Platform.isProtectedBrowserUrl(u), true, `Expected protected: ${u}`);
  }
  assert.equal(Platform.isProtectedBrowserUrl('https://github.com/iga2x/WriteRight'), false);
});

test('Phase 21: Manifest generator builds valid, browser-specific MV3 manifests for Chrome, Edge, Brave, Opera, Vivaldi, and Firefox', () => {
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));

  for (const target of Builder.CHROMIUM_TARGETS) {
    const m = Builder.buildManifestForTarget(base, target);
    const v = Builder.validateManifestForTarget(m, target);
    assert.equal(v.ok, true, `${target} manifest invalid: ${v.errors.join(', ')}`);
    assert.equal(m.background.service_worker, 'background.js');
    assert.equal(m.browser_specific_settings, undefined);
  }

  const ff = Builder.buildManifestForTarget(base, 'firefox');
  const ffVal = Builder.validateManifestForTarget(ff, 'firefox');
  assert.equal(ffVal.ok, true, `Firefox manifest invalid: ${ffVal.errors.join(', ')}`);
  assert.ok(Array.isArray(ff.background.scripts) && ff.background.scripts.includes('background.js'));
  assert.equal(ff.background.service_worker, undefined);
  assert.equal(ff.browser_specific_settings.gecko.id, 'writeright@writeright.ext');
  assert.equal(ff.browser_specific_settings.gecko.strict_min_version, '115.0');
});
