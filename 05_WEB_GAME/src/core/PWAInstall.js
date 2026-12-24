/**
 * PWAInstall.js
 * Non-intrusive, web-first PWA installation manager for PROJECT NOVA.
 * - Captures `beforeinstallprompt` (Chromium/Android/Desktop)
 * - Detects iOS Safari (for concise Add-to-Home-Screen guide)
 * - Automatically hides install prompts when running in standalone/fullscreen PWA mode
 */

export class PWAInstallManager {
  constructor() {
    this._deferredPrompt = null;
    this._listeners = new Set();
    this._installed = this.isStandalone();

    this._bindEvents();
  }

  isStandalone() {
    if (typeof window === 'undefined') return false;
    const dmStandalone =
      typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches);
    const iosStandalone = window.navigator && window.navigator.standalone === true;
    return Boolean(dmStandalone || iosStandalone);
  }

  isIosSafari() {
    if (typeof window === 'undefined' || !window.navigator) return false;
    const ua = window.navigator.userAgent || '';
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const isWebKit = /WebKit/i.test(ua);
    const isOtherIosBrowser = /CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua);
    return Boolean(isIOS && isWebKit && !isOtherIosBrowser);
  }

  getState() {
    const isStandalone = this._installed || this.isStandalone();
    const canPromptInstall = !isStandalone && Boolean(this._deferredPrompt);
    const isIosSafari = !isStandalone && !canPromptInstall && this.isIosSafari();
    const showInstallButton = !isStandalone && (canPromptInstall || isIosSafari);

    return {
      isStandalone,
      canPromptInstall,
      isIosSafari,
      showInstallButton,
    };
  }

  subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    listener(this.getState());
    return () => this._listeners.delete(listener);
  }

  _notify() {
    const state = this.getState();
    for (const cb of this._listeners) {
      cb(state);
    }
  }

  _bindEvents() {
    if (typeof window === 'undefined') return;

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this._deferredPrompt = e;
      this._notify();
    });

    window.addEventListener('appinstalled', () => {
      this._deferredPrompt = null;
      this._installed = true;
      this._notify();
    });

    if (typeof window.matchMedia === 'function') {
      for (const query of ['(display-mode: standalone)', '(display-mode: fullscreen)']) {
        const mq = window.matchMedia(query);
        const onChange = () => {
          if (mq.matches) {
            this._installed = true;
            this._deferredPrompt = null;
          }
          this._notify();
        };
        if (typeof mq.addEventListener === 'function') {
          mq.addEventListener('change', onChange);
        } else if (typeof mq.addListener === 'function') {
          mq.addListener(onChange);
        }
      }
    }
  }

  async triggerInstall() {
    const state = this.getState();
    if (state.isStandalone) {
      return { outcome: 'already-installed' };
    }

    if (this._deferredPrompt) {
      try {
        const promptEvent = this._deferredPrompt;
        promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice && choice.outcome === 'accepted') {
          this._deferredPrompt = null;
          this._installed = true;
          this._notify();
          return { outcome: 'accepted' };
        }
        return { outcome: 'dismissed' };
      } catch {
        return { outcome: 'error' };
      }
    }

    if (state.isIosSafari) {
      return { outcome: 'ios-guide' };
    }

    return { outcome: 'unavailable' };
  }
}
