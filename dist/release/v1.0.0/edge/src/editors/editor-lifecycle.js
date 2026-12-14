// WriteRight — Dynamic Editor Lifecycle Manager
// Efficiently observes dynamic editor insertion, removal, and editable attribute toggles
// without scanning the full DOM continuously or leaking observers.
((root) => {
  'use strict';

  const WATCHED_ATTRS = ['contenteditable', 'role', 'disabled', 'readonly', 'aria-readonly', 'aria-disabled'];

  class EditorLifecycle {
    constructor({ target, onMutation, ObserverCtor } = {}) {
      this.target = target || (typeof document !== 'undefined' ? document.documentElement : null);
      this.onMutation = typeof onMutation === 'function' ? onMutation : () => {};
      this.ObserverCtor = ObserverCtor || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
      this._observer = null;
      this._pending = false;
      this._connected = false;
    }

    start() {
      if (this._connected || !this.ObserverCtor || !this.target) return false;
      this._observer = new this.ObserverCtor(() => {
        if (this._pending) return;
        this._pending = true;
        const schedule = typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame
          : (cb) => setTimeout(cb, 0);
        schedule(() => {
          this._pending = false;
          if (!this._connected) return;
          this.onMutation();
        });
      });
      this._observer.observe(this.target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: WATCHED_ATTRS,
      });
      this._connected = true;
      return true;
    }

    stop() {
      this._connected = false;
      this._pending = false;
      if (this._observer) {
        try { this._observer.disconnect(); } catch { /* ignore */ }
        this._observer = null;
      }
    }

    isRunning() {
      return this._connected;
    }
  }

  const api = {
    WATCHED_ATTRS,
    EditorLifecycle,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEditors = root.WriteRightEditors || {};
    root.WriteRightEditors.lifecycle = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
