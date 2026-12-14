'use strict';

// WriteRight — Multi-Browser Manifest Generator & Build Validator
// Generates browser-specific production builds for Chrome, Edge, Brave, Opera, Vivaldi, and Firefox,
// validates every manifest and referenced asset, and prepares the Safari conversion notice.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE_MANIFEST_PATH = path.join(ROOT, 'manifest.json');

const RUNTIME_FILES = [
  'background.js',
  'ai-provider.js',
  'spell-engine.js',
  'personal-dictionary.js',
  'grammar-engine.js',
  'editor-adapters.js',
  'content.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'welcome.html',
  'setup.html',
  'setup.js',
  'help.html',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
  'src/editors/framework-adapter.js',
  'src/editors/editor-classifier.js',
  'src/editors/textarea-adapter.js',
  'src/editors/contenteditable-adapter.js',
  'src/editors/shadow-dom-adapter.js',
  'src/editors/iframe-adapter.js',
  'src/editors/editor-registry.js',
  'src/editors/editor-lifecycle.js',
  'src/platform/browser-detection.js',
  'src/platform/browser-api.js',
  'src/platform/platform-adapters.js',
];

const CHROMIUM_TARGETS = ['chrome', 'edge', 'brave', 'opera', 'vivaldi'];
const ALL_BUILD_TARGETS = [...CHROMIUM_TARGETS, 'firefox'];

function buildManifestForTarget(baseManifest, target) {
  const m = JSON.parse(JSON.stringify(baseManifest));
  if (target === 'firefox') {
    // Firefox MV3 uses event-page background.scripts instead of service_worker
    // and requires browser_specific_settings.gecko with strict_min_version >= 115.0 for storage.session + MV3
    m.background = {
      scripts: [
        'src/platform/browser-api.js',
        'ai-provider.js',
        'background.js',
      ],
    };
    m.browser_specific_settings = {
      gecko: {
        id: 'writeright@writeright.ext',
        strict_min_version: '115.0',
      },
    };
    return m;
  }

  if (CHROMIUM_TARGETS.includes(target)) {
    // Chromium MV3 uses background.service_worker
    m.background = { service_worker: 'background.js' };
    delete m.browser_specific_settings;
    return m;
  }

  throw new Error(`Unsupported build target: ${target}`);
}

function validateManifestForTarget(manifest, target, buildDir) {
  const errors = [];
  if (manifest.manifest_version !== 3) errors.push('manifest_version must be 3');
  if (!manifest.name || !manifest.version) errors.push('name and version are required');

  const checkExists = (rel) => {
    if (buildDir && !fs.existsSync(path.join(buildDir, rel))) {
      errors.push(`Missing referenced asset: ${rel}`);
    }
  };

  if (target === 'firefox') {
    if (!manifest.background || !Array.isArray(manifest.background.scripts) || !manifest.background.scripts.length) {
      errors.push('Firefox MV3 requires background.scripts array');
    } else {
      manifest.background.scripts.forEach(checkExists);
    }
    if (manifest.background && manifest.background.service_worker) {
      errors.push('Firefox build should not specify background.service_worker alongside background.scripts');
    }
    const gecko = manifest.browser_specific_settings && manifest.browser_specific_settings.gecko;
    if (!gecko || !gecko.id || !gecko.strict_min_version) {
      errors.push('Firefox build requires browser_specific_settings.gecko.id and strict_min_version');
    }
  } else {
    if (!manifest.background || !manifest.background.service_worker) {
      errors.push(`${target} MV3 requires background.service_worker`);
    } else {
      checkExists(manifest.background.service_worker);
    }
  }

  if (manifest.action && manifest.action.default_popup) checkExists(manifest.action.default_popup);
  if (manifest.icons) Object.values(manifest.icons).forEach(checkExists);
  if (Array.isArray(manifest.content_scripts)) {
    for (const cs of manifest.content_scripts) {
      (cs.js || []).forEach(checkExists);
      (cs.css || []).forEach(checkExists);
    }
  }

  return { ok: errors.length === 0, errors };
}

function copyRuntimeToDir(targetDir) {
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });
  for (const rel of RUNTIME_FILES) {
    const src = path.join(ROOT, rel);
    const dst = path.join(targetDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function buildAllTargets() {
  const baseManifest = JSON.parse(fs.readFileSync(BASE_MANIFEST_PATH, 'utf8'));
  const results = [];

  for (const target of ALL_BUILD_TARGETS) {
    const outDir = path.join(ROOT, 'dist', target);
    copyRuntimeToDir(outDir);
    const targetManifest = buildManifestForTarget(baseManifest, target);
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(targetManifest, null, 2) + '\n', 'utf8');
    const validation = validateManifestForTarget(targetManifest, target, outDir);
    if (!validation.ok) {
      throw new Error(`Validation failed for ${target}: ${validation.errors.join('; ')}`);
    }
    results.push({ target, version: targetManifest.version, outDir, files: RUNTIME_FILES.length + 1, ok: true });
  }

  // Safari: honest conversion notice only (requires macOS + Xcode)
  const safariDir = path.join(ROOT, 'dist', 'safari');
  fs.mkdirSync(safariDir, { recursive: true });
  fs.writeFileSync(
    path.join(safariDir, 'README_SAFARI_CONVERSION.txt'),
    'WriteRight Safari Web Extension Readiness\n' +
    '=========================================\n\n' +
    'Safari Web Extensions cannot be compiled or code-signed on Windows.\n' +
    'On macOS with Xcode installed, convert the verified Chrome build via:\n\n' +
    '  xcrun safari-web-extension-converter dist/chrome --project-location dist/safari-xcode --app-name WriteRight --bundle-identifier com.writeright.extension\n\n' +
    'See docs/PHASE_21_CROSS_BROWSER_REPORT.md for the full Apple Developer & Xcode migration plan.\n',
    'utf8'
  );

  return results;
}

if (require.main === module) {
  const results = buildAllTargets();
  console.log(JSON.stringify({ built: results.length, targets: results.map((r) => ({ target: r.target, files: r.files, ok: r.ok })) }, null, 2));
}

module.exports = {
  RUNTIME_FILES,
  CHROMIUM_TARGETS,
  ALL_BUILD_TARGETS,
  buildManifestForTarget,
  validateManifestForTarget,
  buildAllTargets,
};
