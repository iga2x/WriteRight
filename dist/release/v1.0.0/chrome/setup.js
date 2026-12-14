(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let step = 1;
  let mode = 'builtin';

  function showStep(n) {
    step = Math.max(1, Math.min(6, n));
    $('stepBadge').textContent = `Step ${step} of 6`;
    for (const sec of document.querySelectorAll('.step')) {
      sec.classList.toggle('active', Number(sec.dataset.step) === step);
    }
    if (step === 3) {
      $('cfgBuiltin').style.display = mode === 'builtin' ? 'block' : 'none';
      $('cfgCloud').style.display = mode === 'languagetool-cloud' ? 'block' : 'none';
      $('cfgLocal').style.display = mode === 'languagetool-local' ? 'block' : 'none';
    }
    if (step === 4) {
      $('wConsentRow').style.display = mode === 'languagetool-cloud' ? 'flex' : 'none';
      if (mode === 'builtin') {
        $('privSummary').textContent = 'Built-in mode: all grammar checking runs locally inside Chrome. Your writing never leaves your device.';
      } else if (mode === 'languagetool-local') {
        $('privSummary').textContent = 'Local LanguageTool mode: text is sent only to your own local server (' + ($('wLocalUrl').value.trim() || 'http://localhost:8010/v2') + '). It never leaves your network.';
      } else {
        $('privSummary').textContent = 'LanguageTool Cloud mode: text in active fields (up to 20,000 characters) is sent over HTTPS to LanguageTool for checking. WriteRight never logs your text or switches providers silently.';
      }
    }
  }

  for (const opt of document.querySelectorAll('.opt')) {
    opt.addEventListener('click', () => {
      mode = opt.dataset.mode;
      for (const o of document.querySelectorAll('.opt')) o.classList.toggle('selected', o === opt);
      const radio = opt.querySelector('input[type=radio]');
      if (radio) radio.checked = true;
    });
  }

  for (const b of document.querySelectorAll('[data-next]')) {
    b.addEventListener('click', () => showStep(step + 1));
  }
  for (const b of document.querySelectorAll('[data-prev]')) {
    b.addEventListener('click', () => showStep(step - 1));
  }

  $('privNext').addEventListener('click', () => {
    if (mode === 'languagetool-cloud' && !$('wConsent').checked) {
      $('privSummary').textContent = 'Please check the consent box below before continuing with LanguageTool Cloud (or go back and select Built-in mode).';
      return;
    }
    showStep(5);
  });

  $('skipNow').addEventListener('click', async () => {
    await chrome.storage.sync.set({ grammarProvider: 'builtin', grammarCloudConsent: false, setupCompleted: true });
    showStep(6);
  });

  $('wTestBtn').addEventListener('click', async () => {
    const out = $('testOut');
    if (mode === 'builtin') {
      out.textContent = 'READY ✓ — Built-in offline grammar checker is active.';
      return;
    }
    const apiUrl = mode === 'languagetool-local' ? $('wLocalUrl').value.trim() : $('wCloudUrl').value.trim();
    let parsed;
    try { parsed = new URL(apiUrl); } catch { out.textContent = 'Invalid URL.'; return; }
    chrome.permissions.request({ origins: [parsed.origin + '/*'] }, async (granted) => {
      if (!granted) { out.textContent = 'Permission denied for ' + parsed.origin; return; }
      out.textContent = 'Testing connection…';
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'grammarTestConnection',
          provider: mode,
          apiUrl,
          username: $('wCloudUser').value.trim(),
          apiKey: $('wCloudKey').value.trim(),
        });
        out.textContent = res && res.ok ? `CONNECTED ✓ (${res.latencyMs || 0}ms)` : `${(res && res.status) || 'FAILED'}: ${(res && res.error) || 'Connection failed.'}`;
      } catch {
        out.textContent = 'Could not reach background worker.';
      }
    });
  });

  $('saveFinish').addEventListener('click', async () => {
    const apiUrl = mode === 'languagetool-local'
      ? ($('wLocalUrl').value.trim() || 'http://localhost:8010/v2')
      : mode === 'languagetool-cloud'
        ? ($('wCloudUrl').value.trim() || 'https://api.languagetoolplus.com/v2')
        : 'https://api.languagetool.org/v2';

    await chrome.storage.sync.set({
      grammarProvider: mode,
      grammarCloudConsent: mode === 'languagetool-cloud' ? $('wConsent').checked : false,
      apiUrl,
      setupCompleted: true,
    });
    if (mode === 'languagetool-cloud') {
      await chrome.storage.local.set({
        username: $('wCloudUser').value.trim(),
        apiKey: $('wCloudKey').value.trim(),
      });
    }
    try { chrome.runtime.sendMessage({ type: 'clearCache' }); } catch { /* ignore */ }
    showStep(6);
  });

  $('openHelpBtn').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('help.html') }));
  $('openDemoBtn').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') }));
})();
