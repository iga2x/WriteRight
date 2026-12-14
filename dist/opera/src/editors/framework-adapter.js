// WriteRight — Framework-Safe DOM Event & Value Adapter
// Works with React, Vue, Angular, Svelte, and vanilla JS using public DOM APIs only.
// Never accesses private framework internals (__reactProps, __vue__, etc.).
((root) => {
  'use strict';

  function setNativeControlValue(el, nextValue) {
    if (!el) return;
    try {
      const tag = (el.tagName || '').toUpperCase();
      const proto =
        tag === 'TEXTAREA' && typeof HTMLTextAreaElement !== 'undefined'
          ? HTMLTextAreaElement.prototype
          : tag === 'INPUT' && typeof HTMLInputElement !== 'undefined'
            ? HTMLInputElement.prototype
            : null;
      const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (desc && typeof desc.set === 'function') {
        desc.set.call(el, nextValue);
      } else {
        el.value = nextValue;
      }
    } catch {
      el.value = nextValue;
    }
  }

  function dispatchBeforeInput(el, text, inputType = 'insertReplacementText') {
    if (!el || typeof el.dispatchEvent !== 'function') return true;
    try {
      const InputEvt = typeof InputEvent !== 'undefined' ? InputEvent : Event;
      const evt = new InputEvt('beforeinput', {
        bubbles: true,
        cancelable: true,
        composed: true,
        inputType,
        data: text,
      });
      return el.dispatchEvent(evt);
    } catch {
      return true;
    }
  }

  function dispatchFrameworkEvents(el, text, inputType = 'insertReplacementText') {
    if (!el || typeof el.dispatchEvent !== 'function') return;
    try {
      const InputEvt = typeof InputEvent !== 'undefined' ? InputEvent : Event;
      el.dispatchEvent(new InputEvt('input', { bubbles: true, composed: true, inputType, data: text }));
    } catch {
      try { el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); } catch { /* ignore */ }
    }
    try {
      el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    } catch { /* ignore */ }
  }

  const api = {
    setNativeControlValue,
    dispatchBeforeInput,
    dispatchFrameworkEvents,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEditors = root.WriteRightEditors || {};
    root.WriteRightEditors.framework = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
