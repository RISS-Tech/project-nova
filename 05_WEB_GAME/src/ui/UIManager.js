/**
 * UIManager.js
 * Mockup-faithful Sci-Fi HUD Overlay for PROJECT NOVA (Milestone 1):
 * - Title Screen: Chamfered PROJECT NOVA logo frame, glowing START dock,
 *   corner [SETTINGS], [AUDIO], [CREDITS], PRESS START TO LAUNCH & PILOT ID.
 * - Hangar Screen: Top bar with BACK + 2,450 Coins + 50 NOVA CHIPS + Settings,
 *   live 3D-projected ship SVG callout lines, bottom-left 3 ship cards with icons,
 *   bottom-center 28-segment Nano-Assembly LED bar, and bottom-right gold-cyan CONFIRM & LAUNCH.
 */

import { SCREENS, SHIP_CLASSES, STAGES, UPGRADE_CONFIG } from '../core/GameState.js';

const SEGMENT_COUNT = 28;
const PORTFOLIO_URL = 'https://rissabside.pages.dev/';

const SHIP_SVGS = {
  VELOCITY: `
    <svg viewBox="0 0 80 54" width="64" height="44" fill="none">
      <path d="M40 4 L47 22 L72 36 L68 42 L48 36 L45 48 L40 44 L35 48 L32 36 L12 42 L8 36 L33 22 Z" fill="#2a78c8" stroke="#78efff" stroke-width="1.6"/>
      <path d="M40 8 L44 24 L40 34 L36 24 Z" fill="#d8eeff"/>
      <path d="M37 18 L43 18 L42 26 L38 26 Z" fill="#103654" stroke="#62ecff" stroke-width="1"/>
    </svg>
  `,
  TITAN: `
    <svg viewBox="0 0 80 54" width="64" height="44" fill="none">
      <path d="M26 7 L34 14 L46 14 L54 7 L60 22 L70 30 L64 44 L50 42 L48 48 L32 48 L30 42 L16 44 L10 30 L20 22 Z" fill="#6b3438" stroke="#ff7a6b" stroke-width="1.6"/>
      <rect x="34" y="18" width="12" height="16" rx="2" fill="#291418" stroke="#ff9a76" stroke-width="1.2"/>
      <path d="M22 14 L28 14 L28 36 L22 36 Z M52 14 L58 14 L58 36 L52 36 Z" fill="#a8433b" opacity="0.85"/>
    </svg>
  `,
  PHANTOM: `
    <svg viewBox="0 0 80 54" width="64" height="44" fill="none">
      <path d="M40 6 L46 20 L62 12 L58 34 L72 42 L50 44 L44 48 L40 42 L36 48 L30 44 L8 42 L22 34 L18 12 L34 20 Z" fill="#3a2452" stroke="#d07cff" stroke-width="1.6"/>
      <path d="M40 12 L44 26 L40 34 L36 26 Z" fill="#231236" stroke="#e9a8ff" stroke-width="1.1"/>
    </svg>
  `,
};

export class UIManager {
  constructor(container, gameState, callbacks = {}) {
    this.container = container;
    this.gameState = gameState;
    this.callbacks = callbacks;
    this.audio = callbacks.audio || null;
    this.pwaInstall = callbacks.pwaInstall || null;

    this.els = {};
    this._toastTimer = null;
    this._globalToastTimer = null;
    this._wasInHangar = false;
    this.upgradesPanelOpen = !this._isCompactViewport();

    this._renderDOM();
    this._bindEvents();
    this._subscribeState();
    this._subscribePWA();
    this._syncAudioUI();
    this._syncProgressionUI();
    this._syncStageSelectorUI();
    this._syncUI();
  }

  _isCompactViewport() {
    return window.innerHeight <= 540 || window.innerWidth <= 960;
  }

  setUpgradesPanelOpen(open) {
    this.upgradesPanelOpen = Boolean(open);
    this._applyUpgradesPanelState();
  }

  toggleUpgradesPanel() {
    this.setUpgradesPanelOpen(!this.upgradesPanelOpen);
  }

  closeUpgradesPanel() {
    if (!this.upgradesPanelOpen) return false;
    this.setUpgradesPanelOpen(false);
    return true;
  }

  handleEscapeKey() {
    if (this.els.modalBackdrop && this.els.modalBackdrop.classList.contains('open')) {
      this._closeModal();
      return true;
    }
    return this.closeUpgradesPanel();
  }

  _applyUpgradesPanelState() {
    const { screen, selectedShip } = this.gameState;
    const inHangar =
      screen === SCREENS.HANGAR || screen === SCREENS.ASSEMBLING || screen === SCREENS.READY;
    const selectedMeta = selectedShip ? SHIP_CLASSES[selectedShip] : null;
    const isUnlockedSelection = !selectedShip || Boolean(selectedMeta?.unlocked);
    const canShow = inHangar && isUnlockedSelection;

    if (this.els.shipUpgradesPanel) {
      this.els.shipUpgradesPanel.classList.toggle('is-open', canShow && this.upgradesPanelOpen);
    }
    if (this.els.btnToggleUpgrades) {
      this.els.btnToggleUpgrades.style.display = canShow ? '' : 'none';
      this.els.btnToggleUpgrades.classList.toggle('active', canShow && this.upgradesPanelOpen);
      this.els.btnToggleUpgrades.setAttribute(
        'aria-expanded',
        String(canShow && this.upgradesPanelOpen)
      );
    }
  }

  hideLoader() {
    if (this.els.loader) this.els.loader.classList.add('hidden');
  }

  openInfoModal(title, bodyHTML) {
    this._openModal(title, bodyHTML);
  }

  showHoverTooltip(label, sublabel, accentHex, clientX, clientY) {
    if (!this.els.raycastTooltip) return;
    this.els.raycastTooltipTitle.textContent = label;
    this.els.raycastTooltipSub.textContent = sublabel;
    this.els.raycastTooltip.style.setProperty('--tip-accent', accentHex || '#00e5ff');

    const pad = 18;
    const tipW = 290;
    const tipH = 64;
    const left = Math.min(window.innerWidth - tipW - 14, clientX + pad);
    const top = Math.max(76, Math.min(window.innerHeight - tipH - 110, clientY - 14));
    this.els.raycastTooltip.style.left = `${left}px`;
    this.els.raycastTooltip.style.top = `${top}px`;
    this.els.raycastTooltip.classList.add('visible');
  }

  hideHoverTooltip() {
    if (this.els.raycastTooltip) {
      this.els.raycastTooltip.classList.remove('visible');
    }
  }

  /**
   * Controls the smooth cyan-white Energy Portal warp flash when transitioning
   * from the Hexagonal Portal tunnel into HangarScene.
   */
  setPortalFlash(opacity) {
    if (!this.els.portalFlash) return;
    const clamped = Math.max(0, Math.min(1, opacity));
    this.els.portalFlash.style.opacity = clamped.toFixed(3);
  }

  /**
   * Updates the 3 SVG leader lines & callout labels to track live projected 3D ship anchors.
   */
  updateCalloutPositions(points) {
    if (!this.els.calloutLayer || !points) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const clampX = (v, min, max) => Math.max(min, Math.min(max, v));
    const clampY = (v, min, max) => Math.max(min, Math.min(max, v));

    // 1. Upper-Left: NANO-ASSEMBLY / HULL STATUS
    const p1 = points.assembly;
    const p1x = clampX(p1.x, w * 0.25, w * 0.65);
    const p1y = clampY(p1.y, h * 0.22, h * 0.62);
    const l1x = clampX(p1x - 105, 145, w * 0.42);
    const l1y = clampY(p1y - 68, 108, h * 0.45);
    this._setPolyline(this.els.lineAssembly, this.els.dotAssembly, p1x, p1y, l1x + 18, l1y, l1x, l1y);
    this.els.labelAssembly.style.left = `${l1x - 8}px`;
    this.els.labelAssembly.style.top = `${l1y}px`;

    // 2. Upper-Right: CRAFT CLASS & LEVEL
    const p2 = points.craft;
    const p2x = clampX(p2.x, w * 0.35, w * 0.72);
    const p2y = clampY(p2.y, h * 0.20, h * 0.56);
    const l2x = clampX(p2x + 76, w * 0.50, w - 190);
    const l2y = clampY(p2y - 72, 108, h * 0.42);
    this._setPolyline(this.els.lineCraft, this.els.dotCraft, p2x, p2y, l2x - 18, l2y, l2x, l2y);
    this.els.labelCraft.style.left = `${l2x + 8}px`;
    this.els.labelCraft.style.top = `${l2y}px`;

    // 3. Lower-Center: SYSTEM CALIBRATION / STATUS
    const p3 = points.system;
    const p3x = clampX(p3.x, w * 0.25, w * 0.68);
    const p3y = clampY(p3.y, h * 0.44, h * 0.72);
    const l3x = clampX(p3x + 68, w * 0.40, w - 230);
    const l3y = clampY(p3y + 52, h * 0.56, h - 150);
    this._setPolyline(this.els.lineSystem, this.els.dotSystem, p3x, p3y, l3x - 18, l3y, l3x, l3y);
    this.els.labelSystem.style.left = `${l3x + 8}px`;
    this.els.labelSystem.style.top = `${l3y}px`;
  }

  _setPolyline(poly, dot, x1, y1, x2, y2, x3, y3) {
    if (!poly || !dot) return;
    poly.setAttribute('points', `${x1},${y1} ${x2},${y2} ${x3},${y3}`);
    dot.setAttribute('cx', x1);
    dot.setAttribute('cy', y1);
  }

  _renderDOM() {
    const ticksHTML = Array.from({ length: SEGMENT_COUNT }, (_, i) => `<span class="seg-tick" data-idx="${i}"></span>`).join('');

    this.container.innerHTML = `
      <!-- Initial Asset Loader Veil -->
      <div class="loading-veil" id="loading-veil">
        <div class="loading-title">PROJECT NOVA</div>
        <div class="loading-sub">INITIALIZING HOLOGRAM CORE &amp; HANGAR SYSTEMS...</div>
      </div>

      <!-- =================================================================
           1. TITLE SCREEN LAYER (Parallax Diorama Left-Vignette HUD)
           ================================================================= -->
      <section class="screen-layer active" id="layer-title">
        <header class="title-top-bar">
          <div class="title-corner-tag">
            <div class="corner-bevel-box">CAMPAIGN STG 1&ndash;5 // READY TO LAUNCH</div>
            <div class="corner-hatch"></div>
          </div>

          <div class="title-top-right">
            <div class="title-top-actions">
              <button class="title-util-btn btn-pwa-install" id="btn-title-install" type="button" title="Install PROJECT NOVA App">
                <span>&#8681; INSTALL APP</span>
              </button>
              <button class="title-util-btn" id="btn-audio" type="button" title="Toggle Audio">
                <span id="audio-btn-text">&#128266; AUDIO: ON</span>
              </button>
              <button class="title-util-btn" id="btn-credits" type="button" title="Credits">
                <span>CREDITS</span>
              </button>
              <span class="version-pill">v1.5.0</span>
              <button class="icon-square-btn btn-fullscreen-toggle" id="btn-title-fullscreen" type="button" title="Toggle Fullscreen">
                <span class="fs-icon">&#x26F6;</span>
              </button>
            </div>
          </div>
        </header>

        <div class="title-left-column">
          <div class="title-logo-frame">
            <div class="logo-chevron-crest top">&#x2303;</div>
            <div class="logo-lens-flare"></div>
            <div class="logo-project">PROJECT</div>
            <div class="logo-nova">NOVA</div>
            <div class="logo-subtitle">SPACE SHOOTER</div>
            <div class="logo-chevron-crest bottom">&#x2304;</div>
          </div>

          <nav class="title-menu-stack" aria-label="Main Menu">
            <button class="btn-start-frame" id="btn-start" type="button">
              <span class="btn-start-label">PLAY <span class="btn-start-arrow">&#x276F;</span></span>
              <span class="btn-start-sub">LAUNCH HANGAR BAY 01</span>
            </button>

            <div class="title-menu-secondary">
              <button class="title-menu-btn" id="btn-title-stages" type="button">
                <span>STG 1-5</span>
              </button>
              <button class="title-menu-btn" id="btn-title-hangar" type="button">
                <span>HANGAR</span>
              </button>
              <button class="title-menu-btn" id="btn-title-upgrade" type="button">
                <span>UPGRADE</span>
              </button>
              <button class="title-menu-btn" id="btn-title-settings" type="button">
                <span>OPTIONS</span>
              </button>
            </div>
          </nav>
        </div>

        <footer class="title-bottom-bar">
          <div class="title-bottom-left-tag">
            <a
              class="title-portfolio-link"
              id="link-title-portfolio"
              href="${PORTFOLIO_URL}"
              target="_blank"
              rel="noopener noreferrer"
              title="More Projects by RissABside"
            >MORE BY RISSABSIDE &#x2197;</a>
          </div>
          <div class="title-bottom-center-hint">TAP TO START / ENTER HANGAR</div>
          <div class="title-bottom-right">PILOT ID: NOVA-01 &bull; &copy; 2026 PROJECT NOVA</div>
        </footer>
      </section>

      <!-- =================================================================
           2. FLY-THROUGH TRANSITION LAYER
           ================================================================= -->
      <section class="screen-layer flythrough-hud" id="layer-flythrough">
        <div class="flythrough-pill">
          <span class="flythrough-chevrons">&gt;&gt;&gt;</span>
          <span>AUTOPILOT ENGAGED // ENTERING HANGAR BAY 01</span>
          <span class="flythrough-chevrons">&lt;&lt;&lt;</span>
        </div>
      </section>

      <!-- =================================================================
           3. HANGAR / ASSEMBLING / READY LAYER (Mockup-Faithful)
           ================================================================= -->
      <section class="screen-layer" id="layer-hangar">
        <!-- Live 3D-Projected Ship Callout Leader Lines -->
        <div class="callout-overlay" id="callout-overlay">
          <svg class="callout-svg" id="callout-svg">
            <polyline id="line-assembly" fill="none" stroke="#45e8ff" stroke-width="1.4" opacity="0.85"/>
            <circle id="dot-assembly" r="3.6" fill="#6ef6ff"/>

            <polyline id="line-craft" fill="none" stroke="#45e8ff" stroke-width="1.4" opacity="0.85"/>
            <circle id="dot-craft" r="3.6" fill="#6ef6ff"/>

            <polyline id="line-system" fill="none" stroke="#45e8ff" stroke-width="1.4" opacity="0.85"/>
            <circle id="dot-system" r="3.6" fill="#6ef6ff"/>
          </svg>

          <div class="callout-label align-right" id="label-assembly">
            <div class="callout-title" id="co-asm-title">HOLOGRAM STANDBY</div>
            <div class="callout-sub" id="co-asm-sub">AWAITING CLASS SELECTION</div>
          </div>

          <div class="callout-label" id="label-craft">
            <div class="callout-title" id="co-craft-title">VELOCITY &bull; LV. 1</div>
            <div class="callout-mini-bar"><div class="callout-mini-bar-fill" id="co-craft-bar"></div></div>
          </div>

          <div class="callout-label" id="label-system">
            <div class="callout-sub" id="co-sys-line1">&bull; SYSTEM STANDBY</div>
            <div class="callout-sub" id="co-sys-line2">&bull; DRAG TO INSPECT FRAME</div>
          </div>
        </div>

        <!-- Top Header Bar -->
        <header class="hangar-top-bar">
          <div class="hangar-top-left">
            <button class="btn-back" id="btn-back" type="button">
              <span>&lsaquo;</span>
              <span>BACK</span>
            </button>
            <div class="hangar-brand">
              <div class="hangar-brand-main">PROJECT NOVA</div>
              <div class="hangar-brand-sub">HANGAR &bull; SHIP ASSEMBLY &bull; ประกอบร่างยาน</div>
            </div>
          </div>

          <div class="hangar-top-right">
            <div class="currency-pill gold" title="Pilot Credits (Earned in Stage 1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9.5" fill="#f0b840" stroke="#ffe599" stroke-width="1.6"/>
                <circle cx="12" cy="12" r="6" stroke="#8a5a08" stroke-width="1.4"/>
                <path d="M12 8.2 V15.8 M10 10.2 H13.8 M10 13.8 H13.8" stroke="#664003" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
              <span id="hangar-credits-val">0 CR</span>
            </div>

            <div class="currency-pill chips" title="Stage 1 High Score">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M12 3 L14.8 8.7 L21 9.6 L16.5 14 L17.6 20.2 L12 17.3 L6.4 20.2 L7.5 14 L3 9.6 L9.2 8.7 Z" fill="#0d3c5c" stroke="#3ae8ff" stroke-width="1.6" stroke-linejoin="round"/>
              </svg>
              <span id="hangar-highscore-val">BEST 000000</span>
            </div>

            <button class="corner-action-btn btn-mobile-upgrades" id="btn-toggle-upgrades" type="button" title="Ship Upgrades">
              <span>&#9889; UPGRADES</span>
            </button>

            <button class="corner-action-btn btn-pwa-install" id="btn-hangar-install" type="button" title="Install PROJECT NOVA App">
              <span>&#8681; INSTALL APP</span>
            </button>

            <button class="icon-square-btn" id="btn-hangar-settings" type="button" title="Settings">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="3.2"/>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>
              </svg>
            </button>

            <button class="icon-square-btn btn-fullscreen-toggle" id="btn-hangar-fullscreen" type="button" title="Toggle Fullscreen">
              <span class="fs-icon">&#x26F6;</span>
            </button>
          </div>
        </header>

        <!-- Locked Blueprint Floating Status Banner -->
        <div class="locked-floating-badge" id="locked-floating-badge">
          <span class="locked-badge-title">&#128274; BLUEPRINT LOCKED</span>
          <span class="locked-badge-sub" id="locked-badge-sub">CLASS 02 TITAN &bull; HOLOGRAPHIC PREVIEW</span>
        </div>

        <!-- Compact Hangar Camera Preset Pills (top-left below header, safe-area ready) -->
        <div class="hangar-cam-presets" id="hangar-cam-presets" role="group" aria-label="Hangar Camera Views">
          <button class="cam-preset-btn" data-preset="WIDE" type="button">[ WIDE ]</button>
          <button class="cam-preset-btn active" data-preset="HERO" type="button">[ HERO ]</button>
          <button class="cam-preset-btn" data-preset="REAR" type="button">[ REAR ]</button>
          <button class="cam-preset-btn" data-preset="TROPHY" type="button">[ TROPHY ]</button>
        </div>

        <!-- Ship Compact Upgrade Panel (Toggleable on Desktop & Mobile Landscape) -->
        <aside class="ship-upgrades-panel" id="ship-upgrades-panel">
          <div class="upg-panel-head">
            <span class="upg-panel-title">SHIP UPGRADES</span>
            <span class="upg-panel-sub" id="upg-panel-sub">VELOCITY MK-I</span>
            <button class="upg-mobile-close" id="btn-close-upgrades" type="button" aria-label="Close Ship Upgrades">&times;</button>
          </div>
          <div class="upg-ship-spec-line" id="upg-ship-spec-line">TWIN NOVA LASERS &bull; 0.14s FIRE</div>
          <div class="upg-list">
            ${Object.values(UPGRADE_CONFIG.stats)
              .map(
                (st) => `
              <div class="upg-row" data-stat="${st.key}">
                <div class="upg-row-top">
                  <span class="upg-stat-name">${st.label}</span>
                  <span class="upg-stat-val" id="upg-val-${st.key}">--</span>
                </div>
                <div class="upg-row-bottom">
                  <div class="upg-pips" id="upg-pips-${st.key}">
                    <span class="upg-pip" data-lv="1"></span>
                    <span class="upg-pip" data-lv="2"></span>
                    <span class="upg-pip" data-lv="3"></span>
                  </div>
                  <button class="btn-upgrade-stat" id="btn-upg-${st.key}" data-stat="${st.key}" type="button">
                    300 CR
                  </button>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </aside>

        <!-- Bottom 3-Zone Command Dock -->
        <footer class="hangar-bottom-bar">
          <!-- Bottom-Left: 3 Ship Class Selector Cards -->
          <div class="ship-cards-row">
            ${Object.values(SHIP_CLASSES)
              .map(
                (ship) => `
              <button class="ship-card" type="button" data-ship="${ship.id}">
                ${ship.unlocked ? '' : '<span class="ship-card-lock">&#128274;</span>'}
                <div class="ship-card-icon">${SHIP_SVGS[ship.id]}</div>
                <div class="ship-card-name">[ ${ship.name} ]</div>
                <div class="ship-card-status" id="card-status-${ship.id}">
                  ${ship.unlocked ? '&bull; ONLINE' : '&bull; LOCKED'}
                </div>
              </button>
            `
              )
              .join('')}
          </div>

          <!-- Bottom-Center: Segmented Nano-Assembly Progress Bar -->
          <div class="assembly-dock-center">
            <div class="segmented-bar-shell">
              <div class="segmented-ticks" id="segmented-ticks">${ticksHTML}</div>
              <div class="segmented-caption" id="segmented-caption">
                SELECT [ VELOCITY ], [ TITAN ] OR [ PHANTOM ] TO INITIATE NANO-ASSEMBLY
              </div>
            </div>
          </div>

          <!-- Bottom-Right: Compact Stage Selector + Gold-Cyan Chamfered CONFIRM & LAUNCH -->
          <div class="launch-dock-right">
            <div class="stage-selector-bar" id="stage-selector-bar" role="group" aria-label="Select Stage">
              <button class="stage-pill-btn active" id="btn-stage-1" data-stage="1" type="button">
                <span class="stage-pill-code">STG 1</span>
                <span class="stage-pill-name">ORBIT</span>
              </button>
              <button class="stage-pill-btn locked" id="btn-stage-2" data-stage="2" type="button">
                <span class="stage-pill-lock" id="stage-2-lock">&#128274;</span>
                <span class="stage-pill-code">STG 2</span>
                <span class="stage-pill-name">ASTEROID</span>
              </button>
              <button class="stage-pill-btn locked" id="btn-stage-3" data-stage="3" type="button">
                <span class="stage-pill-lock" id="stage-3-lock">&#128274;</span>
                <span class="stage-pill-code">STG 3</span>
                <span class="stage-pill-name">NOVA</span>
              </button>
              <button class="stage-pill-btn locked" id="btn-stage-4" data-stage="4" type="button">
                <span class="stage-pill-lock" id="stage-4-lock">&#128274;</span>
                <span class="stage-pill-code">STG 4</span>
                <span class="stage-pill-name">CRYO</span>
              </button>
              <button class="stage-pill-btn locked" id="btn-stage-5" data-stage="5" type="button">
                <span class="stage-pill-lock" id="stage-5-lock">&#128274;</span>
                <span class="stage-pill-code">STG 5</span>
                <span class="stage-pill-name">DYSON</span>
              </button>
            </div>
            <button class="btn-confirm-launch" id="btn-launch" type="button" disabled>
              CONFIRM &amp; LAUNCH &bull; ยืนยันยาน
            </button>
          </div>
        </footer>

        <div class="launch-toast" id="launch-toast">
          <div class="launch-toast-title" id="launch-toast-title">VELOCITY CONFIRMED // LAUNCH SEQUENCE ARMED</div>
          <div class="launch-toast-sub" id="launch-toast-sub">SYSTEMS VERIFIED &mdash; READY FOR STAGE 1 SORTIE</div>
        </div>

        <!-- 3D Raycaster Interactive Hover Tooltip -->
        <div class="raycast-tooltip" id="raycast-tooltip">
          <div class="raycast-tooltip-title" id="raycast-tooltip-title">TARGET</div>
          <div class="raycast-tooltip-sub" id="raycast-tooltip-sub">CLICK TO INSPECT</div>
        </div>
      </section>

      <!-- =================================================================
           4. STAGE 1 GAMEPLAY HUD LAYER (Minimal 2.5D Side-Scrolling HUD)
           ================================================================= -->
      <section class="screen-layer" id="layer-gameplay">
        <header class="gameplay-top-bar">
          <!-- Left: Hull Integrity (HP Bar) + Score -->
          <div class="gp-stats-panel">
            <div class="gp-hull-block">
              <div class="gp-hull-head">
                <span class="gp-label">HULL INTEGRITY</span>
                <span class="gp-hp-text" id="gp-hp-text">100%</span>
              </div>
              <div class="gp-hp-track">
                <div class="gp-hp-fill" id="gp-hp-fill" style="width: 100%;"></div>
              </div>
            </div>

            <div class="gp-score-box">
              <span class="gp-label">SCORE</span>
              <span class="gp-score-value" id="gp-score-value">000000</span>
            </div>
          </div>

          <!-- Center: Stage Designation -->
          <div class="gp-stage-pill">
            <span class="gp-stage-dot"></span>
            <span id="gp-stage-text">STAGE 1 // ORBITAL PERIMETER &bull; WAVE 01</span>
          </div>

          <!-- Right: Auto-Fire Toggle + Return to Hangar + Settings Gear -->
          <div class="gameplay-top-right">
            <button class="gp-action-btn" id="btn-autofire" type="button">
              <span id="autofire-btn-text">AUTO-FIRE: OFF</span>
            </button>
            <button class="gp-action-btn gp-btn-hangar" id="btn-return-hangar" type="button">
              <span>&lsaquo; RETURN TO HANGAR</span>
            </button>
            <button class="icon-square-btn gp-settings-btn" id="btn-gameplay-settings" type="button" title="Audio &amp; Settings">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="3.2"/>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>
              </svg>
            </button>
            <button class="icon-square-btn gp-settings-btn btn-fullscreen-toggle" id="btn-gameplay-fullscreen" type="button" title="Toggle Fullscreen">
              <span class="fs-icon">&#x26F6;</span>
            </button>
          </div>
        </header>

        <!-- Active Power-Up Buffs Bar (Top-Left below Hull/Score) -->
        <div class="gp-buffs-bar" id="gp-buffs-bar">
          <div class="gp-buff-pill shield" id="buff-pill-shield">
            <div class="gp-buff-head">
              <span id="buff-shield-text">SHIELD: 2 HITS</span>
              <span id="buff-shield-time">10.0s</span>
            </div>
            <div class="gp-buff-track">
              <div class="gp-buff-fill shield" id="buff-shield-fill" style="width: 100%;"></div>
            </div>
          </div>

          <div class="gp-buff-pill spread" id="buff-pill-spread">
            <div class="gp-buff-head">
              <span>SPREAD LASER</span>
              <span id="buff-spread-time">10.0s</span>
            </div>
            <div class="gp-buff-track">
              <div class="gp-buff-fill spread" id="buff-spread-fill" style="width: 100%;"></div>
            </div>
          </div>
        </div>

        <!-- Floating Power-Up Pickup Callout -->
        <div class="gp-pickup-toast" id="gp-pickup-toast">+30 HULL</div>

        <!-- Translucent Sci-Fi Boss Warning Alert Banner (never blocks ship visibility) -->
        <div class="boss-warning-banner" id="boss-warning-banner">
          <div class="boss-warning-stripe"></div>
          <div class="boss-warning-title" id="boss-warning-title">&#9888; WARNING // VOID HARBINGER DETECTED &#9888;</div>
          <div class="boss-warning-sub" id="boss-warning-sub">CAPITAL-CLASS DREADNOUGHT ENTERING SECTOR &bull; PREPARE FOR ENGAGEMENT</div>
          <div class="boss-warning-stripe"></div>
        </div>

        <footer class="gameplay-bottom-bar">
          <!-- Stage 1 Boss HP Bar (visible once Void Harbinger enters combat) -->
          <div class="boss-hp-hud" id="boss-hp-hud">
            <div class="boss-hp-head">
              <div class="boss-hp-identity">
                <span class="boss-hp-name" id="boss-hp-name">VOID HARBINGER</span>
                <span class="boss-phase-badge" id="boss-phase-badge">PHASE 1</span>
              </div>
              <span class="boss-hp-pct" id="boss-hp-pct">100%</span>
            </div>
            <div class="boss-hp-track">
              <div class="boss-hp-fill" id="boss-hp-fill" style="width: 100%;"></div>
            </div>
          </div>

          <div class="gameplay-hint-pill" id="gameplay-hint-pill">
            <span>WASD / ARROWS / DRAG TO FLY</span>
            <span class="gp-hint-sep">&bull;</span>
            <span>SPACE / HOLD TO FIRE</span>
            <span class="gp-hint-sep">&bull;</span>
            <span>[F] AUTO-FIRE</span>
            <span class="gp-hint-sep gp-phase-hint-sep" id="gp-phase-hint-sep" style="display:none;">&bull;</span>
            <span id="gp-phase-hint-text" style="display:none;color:#e080ff;">[SHIFT / E] PHASE SHIFT</span>
          </div>
        </footer>

        <!-- PHANTOM Active Ability Thumb Button (shown only while piloting PHANTOM) -->
        <button class="gp-phase-btn" id="btn-phase-shift" type="button" aria-label="Activate Phase Shift">
          <div class="gp-phase-btn-label">[ PHASE ]</div>
          <div class="gp-phase-btn-status" id="phase-btn-status">READY</div>
          <div class="gp-phase-btn-track">
            <div class="gp-phase-btn-fill" id="phase-btn-fill" style="width: 100%;"></div>
          </div>
        </button>
      </section>

      <!-- =================================================================
           5. GAME OVER SUMMARY OVERLAY (STAGE 1)
           ================================================================= -->
      <section class="screen-layer gameover-layer" id="layer-gameover">
        <div class="gameover-card">
          <div class="gameover-eyebrow">HULL INTEGRITY CRITICAL // SIGNAL LOST</div>
          <h2 class="gameover-title">MISSION FAILED</h2>

          <div class="run-rewards-ribbon">
            <span class="reward-cr-badge" id="go-credits-earned">+0 CR EARNED</span>
            <span class="reward-hs-badge" id="go-new-highscore">&#9733; NEW HIGH SCORE!</span>
          </div>

          <div class="gameover-stats-grid">
            <div class="go-stat-box">
              <span class="go-stat-label">FINAL SCORE</span>
              <strong class="go-stat-value score" id="go-final-score">000000</strong>
            </div>
            <div class="go-stat-box">
              <span class="go-stat-label">HOSTILES CLEARED</span>
              <strong class="go-stat-value" id="go-hostiles">0</strong>
            </div>
            <div class="go-stat-box">
              <span class="go-stat-label">WAVE REACHED</span>
              <strong class="go-stat-value" id="go-wave">WAVE 01</strong>
            </div>
          </div>

          <div class="gameover-actions">
            <button class="go-btn go-btn-retry" id="btn-retry-stage1" type="button">
              RETRY STAGE 1
            </button>
            <button class="go-btn go-btn-hangar" id="btn-go-hangar" type="button">
              RETURN TO HANGAR
            </button>
          </div>
        </div>
      </section>

      <!-- =================================================================
           6. STAGE CLEAR / VICTORY OVERLAY (STAGE 1 & STAGE 2)
           ================================================================= -->
      <section class="screen-layer stageclear-layer" id="layer-stage-clear">
        <div class="stageclear-card">
          <div class="stageclear-eyebrow" id="sc-eyebrow">MISSION ACCOMPLISHED // STAGE 1 CLEARED</div>
          <h2 class="stageclear-title" id="sc-title">VOID HARBINGER DESTROYED</h2>
          <div class="trilogy-crest-badge" id="sc-trilogy-badge">&#9733; PROJECT NOVA TRILOGY COMPLETE &bull; TIER 3 TROPHY UNLOCKED &#9733;</div>

          <div class="run-rewards-ribbon">
            <span class="reward-cr-badge" id="sc-credits-earned">+200 CR EARNED</span>
            <span class="reward-hs-badge" id="sc-new-highscore">&#9733; NEW HIGH SCORE!</span>
          </div>

          <div class="gameover-stats-grid">
            <div class="go-stat-box">
              <span class="go-stat-label">FINAL SCORE</span>
              <strong class="go-stat-value score" id="sc-final-score">000000</strong>
            </div>
            <div class="go-stat-box">
              <span class="go-stat-label">HOSTILES CLEARED</span>
              <strong class="go-stat-value" id="sc-hostiles">0</strong>
            </div>
            <div class="go-stat-box">
              <span class="go-stat-label" id="sc-bonus-label">BOSS BONUS</span>
              <strong class="go-stat-value bonus" id="sc-bonus-val">+2,500</strong>
            </div>
          </div>

          <div class="gameover-actions stageclear-actions has-next" id="sc-actions">
            <button class="go-btn go-btn-next" id="btn-next-stage" type="button">
              NEXT STAGE: ASTEROID BELT &rsaquo;
            </button>
            <button class="go-btn go-btn-retry" id="btn-play-again" type="button">
              PLAY AGAIN
            </button>
            <button class="go-btn go-btn-hangar" id="btn-clear-hangar" type="button">
              RETURN TO HANGAR
            </button>
            <button class="go-btn go-btn-share" id="btn-share-result" type="button">
              &#x2197; SHARE RESULT
            </button>
          </div>
        </div>
      </section>

      <!-- Global HUD Toast (Clipboard Copy / PWA Installed Feedback) -->
      <div class="nova-global-toast" id="nova-global-toast" role="status" aria-live="polite">
        COPIED TO CLIPBOARD!
      </div>

      <!-- Energy Portal Warp Flash Veil (Hex Portal -> Hangar transition) -->
      <div class="portal-flash-veil" id="portal-flash-veil"></div>

      <!-- Lightweight Sci-Fi Modal (Settings / Credits) -->
      <div class="nova-modal-backdrop" id="nova-modal-backdrop">
        <div class="nova-modal">
          <div class="nova-modal-head">
            <div class="nova-modal-title" id="nova-modal-title">SETTINGS</div>
            <button class="nova-modal-close" id="nova-modal-close" type="button">CLOSE [X]</button>
          </div>
          <div class="nova-modal-body" id="nova-modal-body"></div>
        </div>
      </div>
    `;

    this.els = {
      loader: this.container.querySelector('#loading-veil'),
      layerTitle: this.container.querySelector('#layer-title'),
      layerFlythrough: this.container.querySelector('#layer-flythrough'),
      layerHangar: this.container.querySelector('#layer-hangar'),
      layerGameplay: this.container.querySelector('#layer-gameplay'),
      layerGameOver: this.container.querySelector('#layer-gameover'),
      layerStageClear: this.container.querySelector('#layer-stage-clear'),
      bossWarningBanner: this.container.querySelector('#boss-warning-banner'),
      bossWarningTitle: this.container.querySelector('#boss-warning-title'),
      bossWarningSub: this.container.querySelector('#boss-warning-sub'),
      bossHpHud: this.container.querySelector('#boss-hp-hud'),
      bossHpName: this.container.querySelector('#boss-hp-name'),
      bossPhaseBadge: this.container.querySelector('#boss-phase-badge'),
      bossHpPct: this.container.querySelector('#boss-hp-pct'),
      bossHpFill: this.container.querySelector('#boss-hp-fill'),
      buffPillShield: this.container.querySelector('#buff-pill-shield'),
      buffShieldText: this.container.querySelector('#buff-shield-text'),
      buffShieldTime: this.container.querySelector('#buff-shield-time'),
      buffShieldFill: this.container.querySelector('#buff-shield-fill'),
      buffPillSpread: this.container.querySelector('#buff-pill-spread'),
      buffSpreadTime: this.container.querySelector('#buff-spread-time'),
      buffSpreadFill: this.container.querySelector('#buff-spread-fill'),
      btnPhaseShift: this.container.querySelector('#btn-phase-shift'),
      phaseBtnStatus: this.container.querySelector('#phase-btn-status'),
      phaseBtnFill: this.container.querySelector('#phase-btn-fill'),
      gpPhaseHintSep: this.container.querySelector('#gp-phase-hint-sep'),
      gpPhaseHintText: this.container.querySelector('#gp-phase-hint-text'),
      gpPickupToast: this.container.querySelector('#gp-pickup-toast'),
      stageClearCard: this.container.querySelector('.stageclear-card'),
      scEyebrow: this.container.querySelector('#sc-eyebrow'),
      scTitle: this.container.querySelector('#sc-title'),
      scTrilogyBadge: this.container.querySelector('#sc-trilogy-badge'),
      scBonusLabel: this.container.querySelector('#sc-bonus-label'),
      scBonusVal: this.container.querySelector('#sc-bonus-val'),
      scActions: this.container.querySelector('#sc-actions'),
      scFinalScore: this.container.querySelector('#sc-final-score'),
      scHostiles: this.container.querySelector('#sc-hostiles'),
      goCreditsEarned: this.container.querySelector('#go-credits-earned'),
      goNewHighScore: this.container.querySelector('#go-new-highscore'),
      scCreditsEarned: this.container.querySelector('#sc-credits-earned'),
      scNewHighScore: this.container.querySelector('#sc-new-highscore'),
      hangarCreditsVal: this.container.querySelector('#hangar-credits-val'),
      hangarHighScoreVal: this.container.querySelector('#hangar-highscore-val'),
      shipUpgradesPanel: this.container.querySelector('#ship-upgrades-panel'),
      upgPanelSub: this.container.querySelector('#upg-panel-sub'),
      upgShipSpecLine: this.container.querySelector('#upg-ship-spec-line'),
      btnToggleUpgrades: this.container.querySelector('#btn-toggle-upgrades'),
      btnCloseUpgrades: this.container.querySelector('#btn-close-upgrades'),
      fullscreenBtns: Array.from(this.container.querySelectorAll('.btn-fullscreen-toggle')),
      upgradeBtns: Array.from(this.container.querySelectorAll('.btn-upgrade-stat')),
      btnNextStage: this.container.querySelector('#btn-next-stage'),
      btnPlayAgain: this.container.querySelector('#btn-play-again'),
      btnClearHangar: this.container.querySelector('#btn-clear-hangar'),
      btnShareResult: this.container.querySelector('#btn-share-result'),
      pwaInstallBtns: Array.from(this.container.querySelectorAll('.btn-pwa-install')),
      globalToast: this.container.querySelector('#nova-global-toast'),
      gpStagePill: this.container.querySelector('.gp-stage-pill'),
      gpStageText: this.container.querySelector('#gp-stage-text'),
      gpHpFill: this.container.querySelector('#gp-hp-fill'),
      gpHpText: this.container.querySelector('#gp-hp-text'),
      gpScoreValue: this.container.querySelector('#gp-score-value'),
      btnAutoFire: this.container.querySelector('#btn-autofire'),
      autoFireBtnText: this.container.querySelector('#autofire-btn-text'),
      btnReturnHangar: this.container.querySelector('#btn-return-hangar'),
      btnGameplaySettings: this.container.querySelector('#btn-gameplay-settings'),
      goFinalScore: this.container.querySelector('#go-final-score'),
      goHostiles: this.container.querySelector('#go-hostiles'),
      goWave: this.container.querySelector('#go-wave'),
      btnRetryStage1: this.container.querySelector('#btn-retry-stage1'),
      btnGoHangar: this.container.querySelector('#btn-go-hangar'),
      btnStart: this.container.querySelector('#btn-start'),
      btnTitleStages: this.container.querySelector('#btn-title-stages'),
      btnTitleHangar: this.container.querySelector('#btn-title-hangar'),
      btnTitleUpgrade: this.container.querySelector('#btn-title-upgrade'),
      btnBack: this.container.querySelector('#btn-back'),
      btnStage1: this.container.querySelector('#btn-stage-1'),
      btnStage2: this.container.querySelector('#btn-stage-2'),
      btnStage3: this.container.querySelector('#btn-stage-3'),
      btnStage4: this.container.querySelector('#btn-stage-4'),
      btnStage5: this.container.querySelector('#btn-stage-5'),
      stage2Lock: this.container.querySelector('#stage-2-lock'),
      stage3Lock: this.container.querySelector('#stage-3-lock'),
      stage4Lock: this.container.querySelector('#stage-4-lock'),
      stage5Lock: this.container.querySelector('#stage-5-lock'),
      camPresetBtns: Array.from(this.container.querySelectorAll('.cam-preset-btn')),
      btnLaunch: this.container.querySelector('#btn-launch'),
      btnTitleSettings: this.container.querySelector('#btn-title-settings'),
      btnHangarSettings: this.container.querySelector('#btn-hangar-settings'),
      btnAudio: this.container.querySelector('#btn-audio'),
      audioBtnText: this.container.querySelector('#audio-btn-text'),
      btnCredits: this.container.querySelector('#btn-credits'),
      calloutLayer: this.container.querySelector('#callout-overlay'),
      lineAssembly: this.container.querySelector('#line-assembly'),
      dotAssembly: this.container.querySelector('#dot-assembly'),
      lineCraft: this.container.querySelector('#line-craft'),
      dotCraft: this.container.querySelector('#dot-craft'),
      lineSystem: this.container.querySelector('#line-system'),
      dotSystem: this.container.querySelector('#dot-system'),
      labelAssembly: this.container.querySelector('#label-assembly'),
      labelCraft: this.container.querySelector('#label-craft'),
      labelSystem: this.container.querySelector('#label-system'),
      coAsmTitle: this.container.querySelector('#co-asm-title'),
      coAsmSub: this.container.querySelector('#co-asm-sub'),
      coCraftTitle: this.container.querySelector('#co-craft-title'),
      coCraftBar: this.container.querySelector('#co-craft-bar'),
      coSysLine1: this.container.querySelector('#co-sys-line1'),
      coSysLine2: this.container.querySelector('#co-sys-line2'),
      lockedBadge: this.container.querySelector('#locked-floating-badge'),
      lockedBadgeSub: this.container.querySelector('#locked-badge-sub'),
      segTicks: Array.from(this.container.querySelectorAll('.seg-tick')),
      segCaption: this.container.querySelector('#segmented-caption'),
      cardStatusMap: {
        VELOCITY: this.container.querySelector('#card-status-VELOCITY'),
        TITAN: this.container.querySelector('#card-status-TITAN'),
        PHANTOM: this.container.querySelector('#card-status-PHANTOM'),
      },
      shipCards: Array.from(this.container.querySelectorAll('.ship-card')),
      launchToast: this.container.querySelector('#launch-toast'),
      launchToastTitle: this.container.querySelector('#launch-toast-title'),
      launchToastSub: this.container.querySelector('#launch-toast-sub'),
      raycastTooltip: this.container.querySelector('#raycast-tooltip'),
      raycastTooltipTitle: this.container.querySelector('#raycast-tooltip-title'),
      raycastTooltipSub: this.container.querySelector('#raycast-tooltip-sub'),
      portalFlash: this.container.querySelector('#portal-flash-veil'),
      modalBackdrop: this.container.querySelector('#nova-modal-backdrop'),
      modalTitle: this.container.querySelector('#nova-modal-title'),
      modalBody: this.container.querySelector('#nova-modal-body'),
      modalClose: this.container.querySelector('#nova-modal-close'),
    };
  }

  _syncAudioUI() {
    const enabled = this.gameState.audioEnabled;
    if (this.els.audioBtnText) {
      this.els.audioBtnText.innerHTML = enabled
        ? '&#128266; AUDIO: ON'
        : '&#128263; AUDIO: OFF';
    }
    const modalAudioBtn = this.container.querySelector('#btn-modal-audio-toggle');
    if (modalAudioBtn) {
      modalAudioBtn.textContent = enabled ? 'ENABLED [ CLICK TO MUTE ]' : 'MUTED [ CLICK TO ENABLE ]';
      modalAudioBtn.style.color = enabled ? '#42ecff' : '#ffb300';
    }
  }

  _bindEvents() {
    // Subtle Sci-Fi hover tick across all interactive HUD controls
    const hoverSelectors = [
      '.corner-action-btn',
      '.title-util-btn',
      '.title-menu-btn',
      '.btn-start-frame',
      '.btn-back',
      '.icon-square-btn',
      '.ship-card',
      '.stage-pill-btn',
      '.cam-preset-btn',
      '.btn-confirm-launch',
      '.btn-upgrade-stat',
      '.gp-action-btn',
      '.go-btn',
      '.nova-modal-close',
    ].join(', ');
    for (const el of this.container.querySelectorAll(hoverSelectors)) {
      el.addEventListener('pointerenter', () => {
        if (!el.disabled && this.audio) this.audio.playHover();
      });
    }

    this.els.btnStart.addEventListener('click', () => {
      if (this.callbacks.onStart) this.callbacks.onStart();
    });

    if (this.els.btnTitleStages) {
      this.els.btnTitleStages.addEventListener('click', () => {
        if (this.audio) this.audio.playHologramOpen('cyan');
        const clearedFlags = {
          1: this.gameState.stage1Cleared,
          2: this.gameState.stage2Cleared,
          3: this.gameState.stage3Cleared,
          4: this.gameState.stage4Cleared,
          5: this.gameState.stage5Cleared,
        };
        const unlockedFlags = {
          1: true,
          2: this.gameState.stage2Unlocked,
          3: this.gameState.stage3Unlocked,
          4: this.gameState.stage4Unlocked,
          5: this.gameState.stage5Unlocked,
        };
        const rows = [1, 2, 3, 4, 5]
          .map((num) => {
            const st = STAGES[num];
            const isCleared = Boolean(clearedFlags[num]);
            const isUnlocked = Boolean(unlockedFlags[num]);
            const badgeClass = isCleared ? 'cleared' : isUnlocked ? 'unlocked' : 'locked';
            const badgeText = isCleared ? 'CLEARED' : isUnlocked ? 'UNLOCKED' : 'LOCKED';
            return `
              <div class="modal-row campaign-sector-row">
                <span>STG ${num} // ${st.shortName}</span>
                <span class="sector-status-badge ${badgeClass}">${badgeText}</span>
              </div>
            `;
          })
          .join('');
        this._openModal(
          'CAMPAIGN SECTORS // STG 1–5',
          `
            <div class="campaign-sector-list">${rows}</div>
            <button id="btn-modal-enter-hangar" class="corner-action-btn campaign-enter-btn" type="button">
              [ ENTER HANGAR &amp; SELECT STAGE &#x276F; ]
            </button>
          `
        );
        const enterBtn = this.container.querySelector('#btn-modal-enter-hangar');
        if (enterBtn) {
          enterBtn.addEventListener('click', () => {
            if (this.audio) this.audio.playClick();
            this._closeModal();
            if (this.callbacks.onStart) this.callbacks.onStart();
          });
        }
      });
    }

    if (this.els.btnTitleHangar) {
      this.els.btnTitleHangar.addEventListener('click', () => {
        if (this.audio) this.audio.playClick();
        if (this.callbacks.onStart) this.callbacks.onStart();
      });
    }

    if (this.els.btnTitleUpgrade) {
      this.els.btnTitleUpgrade.addEventListener('click', () => {
        if (this.audio) this.audio.playClick();
        if (this.callbacks.onStart) this.callbacks.onStart({ openUpgrades: true });
      });
    }

    this.els.btnBack.addEventListener('click', () => {
      if (this.audio) this.audio.playClick();
      if (this.callbacks.onBack) this.callbacks.onBack();
    });

    this.els.btnLaunch.addEventListener('click', () => {
      this.gameState.confirmLaunch();
    });

    for (const stBtn of [this.els.btnStage1, this.els.btnStage2, this.els.btnStage3, this.els.btnStage4, this.els.btnStage5]) {
      if (!stBtn) continue;
      stBtn.addEventListener('click', () => {
        const targetStage = Number(stBtn.dataset.stage) || 1;
        if (this.callbacks.onSelectStage) {
          this.callbacks.onSelectStage(targetStage);
        }
      });
    }

    for (const camBtn of this.els.camPresetBtns) {
      camBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      camBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.audio) this.audio.playClick();
        if (this.callbacks.onSelectCameraPreset) {
          this.callbacks.onSelectCameraPreset(camBtn.dataset.preset);
        }
      });
    }

    this.els.btnAutoFire.addEventListener('click', () => {
      if (this.audio) this.audio.playClick();
      if (this.callbacks.onToggleAutoFire) this.callbacks.onToggleAutoFire();
    });

    if (this.els.btnPhaseShift) {
      this.els.btnPhaseShift.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (this.callbacks.onActivatePhaseShift) this.callbacks.onActivatePhaseShift();
      });
    }

    this.els.btnReturnHangar.addEventListener('click', () => {
      if (this.audio) this.audio.playClick();
      if (this.callbacks.onReturnToHangar) this.callbacks.onReturnToHangar();
    });

    this.els.btnRetryStage1.addEventListener('click', () => {
      if (this.audio) this.audio.playClick();
      if (this.callbacks.onRetryStage1) this.callbacks.onRetryStage1();
    });

    this.els.btnGoHangar.addEventListener('click', () => {
      if (this.audio) this.audio.playClick();
      if (this.callbacks.onReturnToHangar) this.callbacks.onReturnToHangar();
    });

    if (this.els.btnNextStage) {
      this.els.btnNextStage.addEventListener('click', () => {
        if (this.audio) this.audio.playClick();
        if (this.callbacks.onNextStage) this.callbacks.onNextStage();
      });
    }

    this.els.btnPlayAgain.addEventListener('click', () => {
      if (this.audio) this.audio.playClick();
      if (this.callbacks.onPlayAgain) this.callbacks.onPlayAgain();
      else if (this.callbacks.onRetryStage1) this.callbacks.onRetryStage1();
    });

    this.els.btnClearHangar.addEventListener('click', () => {
      if (this.audio) this.audio.playClick();
      if (this.callbacks.onReturnToHangar) this.callbacks.onReturnToHangar();
    });

    if (this.els.btnShareResult) {
      this.els.btnShareResult.addEventListener('click', () => {
        if (this.audio) this.audio.playClick();
        this._shareVictoryResult();
      });
    }

    for (const installBtn of this.els.pwaInstallBtns || []) {
      installBtn.addEventListener('click', () => {
        if (this.audio) this.audio.playClick();
        this._handleInstallClick();
      });
    }

    for (const btn of this.els.upgradeBtns) {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        if (this.callbacks.onUpgradeStat) {
          this.callbacks.onUpgradeStat(btn.dataset.stat);
        }
      });
    }

    // Upgrades panel open/close controls (works cleanly on BOTH desktop and mobile landscape)
    const stopAll = (e) => {
      e.stopPropagation();
    };
    if (this.els.shipUpgradesPanel) {
      this.els.shipUpgradesPanel.addEventListener('pointerdown', stopAll);
      this.els.shipUpgradesPanel.addEventListener('touchstart', stopAll, { passive: true });
      this.els.shipUpgradesPanel.addEventListener('click', stopAll);
    }
    if (this.els.btnToggleUpgrades) {
      this.els.btnToggleUpgrades.addEventListener('pointerdown', stopAll);
      this.els.btnToggleUpgrades.addEventListener('touchstart', stopAll, { passive: true });
      this.els.btnToggleUpgrades.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.audio) this.audio.playClick();
        this.toggleUpgradesPanel();
      });
    }
    if (this.els.btnCloseUpgrades) {
      this.els.btnCloseUpgrades.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      this.els.btnCloseUpgrades.addEventListener(
        'touchstart',
        (e) => {
          e.stopPropagation();
        },
        { passive: true }
      );
      this.els.btnCloseUpgrades.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.audio) this.audio.playClick();
        this.closeUpgradesPanel();
      });
    }

    // Fullscreen toggle buttons across Title, Hangar & Gameplay HUD
    for (const fsBtn of this.els.fullscreenBtns) {
      fsBtn.addEventListener('click', () => {
        if (this.audio) this.audio.playClick();
        if (this.callbacks.onToggleFullscreen) this.callbacks.onToggleFullscreen();
      });
    }

    const syncFullscreenBtns = () => {
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      for (const fsBtn of this.els.fullscreenBtns) {
        fsBtn.classList.toggle('is-fullscreen', isFs);
        fsBtn.title = isFs ? 'Exit Fullscreen' : 'Enter Fullscreen';
      }
    };
    document.addEventListener('fullscreenchange', syncFullscreenBtns);
    document.addEventListener('webkitfullscreenchange', syncFullscreenBtns);
    syncFullscreenBtns();

    for (const card of this.els.shipCards) {
      card.addEventListener('click', () => {
        const shipMeta = SHIP_CLASSES[card.dataset.ship];
        if (this.audio) {
          if (shipMeta && shipMeta.unlocked) this.audio.playClick();
          else this.audio.playLockedBeep();
        }
        if (this.callbacks.onSelectShip) {
          this.callbacks.onSelectShip(card.dataset.ship);
        }
      });
    }

    // Corner utility buttons (Settings, Audio toggle, Credits)
    const openSettings = () => {
      if (this.audio) this.audio.playHologramOpen('cyan');
      const enabled = this.gameState.audioEnabled;
      const musicPct = Math.round(this.gameState.musicVolume * 100);
      const fxPct = Math.round(this.gameState.fxVolume * 100);

      const pwaState = this.pwaInstall
        ? this.pwaInstall.getState()
        : { isStandalone: false, canPromptInstall: false, isIosSafari: false };
      let pwaRowHTML = '';
      if (pwaState.isStandalone) {
        pwaRowHTML =
          '<div class="modal-row"><span>APP MODE</span><strong style="color:#42ecff;">INSTALLED (FULLSCREEN PWA)</strong></div>';
      } else if (pwaState.canPromptInstall) {
        pwaRowHTML = `
          <div class="modal-row">
            <span>INSTALL WEB APP</span>
            <button id="btn-modal-pwa-install" class="corner-action-btn btn-modal-install" type="button">
              [ &#8681; INSTALL APP ]
            </button>
          </div>
        `;
      } else if (pwaState.isIosSafari) {
        pwaRowHTML = `
          <div class="modal-row modal-row-stack">
            <span>INSTALL ON iOS SAFARI</span>
            <span class="ios-install-tip">Tap <strong>Share (&#x2399;)</strong> &rarr; <strong>Add to Home Screen</strong> for Fullscreen Landscape</span>
          </div>
        `;
      }

      this._openModal(
        'SYSTEM SETTINGS // AUDIO MIXER',
        `
          <div class="modal-row">
            <span>MASTER AUDIO</span>
            <button id="btn-modal-audio-toggle" class="corner-action-btn" type="button" style="color:${enabled ? '#42ecff' : '#ffb300'};">
              ${enabled ? 'ENABLED [ CLICK TO MUTE ]' : 'MUTED [ CLICK TO ENABLE ]'}
            </button>
          </div>

          <div class="nova-slider-row">
            <div class="nova-slider-head">
              <span>MUSIC VOLUME (BGM)</span>
              <strong class="nova-slider-val" id="val-music">${musicPct}%</strong>
            </div>
            <input
              id="slider-music"
              class="nova-range-slider"
              type="range"
              min="0"
              max="100"
              step="1"
              value="${musicPct}"
            />
          </div>

          <div class="nova-slider-row">
            <div class="nova-slider-head">
              <span>FX VOLUME (SFX &amp; AMBIENCE)</span>
              <strong class="nova-slider-val" id="val-fx">${fxPct}%</strong>
            </div>
            <input
              id="slider-fx"
              class="nova-range-slider"
              type="range"
              min="0"
              max="100"
              step="1"
              value="${fxPct}"
            />
          </div>

          <div class="modal-row">
            <span>BOSS ALERT DIAGNOSTIC</span>
            <button id="btn-test-boss-warning" class="btn-boss-test" type="button">
              [ TEST BOSS WARNING ]
            </button>
          </div>

          ${pwaRowHTML}
          <div class="modal-row"><span>GRAPHICS QUALITY</span><strong style="color:#42ecff;">HIGH (3D WEBGL + BLOOM)</strong></div>
          <div class="modal-row"><span>BUILD MILESTONE</span><span>CAMPAIGN STG 1–5 // V1.5.0</span></div>
        `
      );

      const modalInstallBtn = this.container.querySelector('#btn-modal-pwa-install');
      if (modalInstallBtn) {
        modalInstallBtn.addEventListener('click', () => {
          if (this.audio) this.audio.playClick();
          this._handleInstallClick();
        });
      }

      const toggleBtn = this.container.querySelector('#btn-modal-audio-toggle');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
          const next = this.gameState.toggleAudio();
          if (next && this.audio) this.audio.playClick();
        });
      }

      const musicSlider = this.container.querySelector('#slider-music');
      const musicValEl = this.container.querySelector('#val-music');
      if (musicSlider && musicValEl) {
        musicSlider.addEventListener('input', () => {
          const pct = Number(musicSlider.value);
          musicValEl.textContent = `${pct}%`;
          this.gameState.setMusicVolume(pct / 100);
        });
      }

      const fxSlider = this.container.querySelector('#slider-fx');
      const fxValEl = this.container.querySelector('#val-fx');
      if (fxSlider && fxValEl) {
        fxSlider.addEventListener('input', () => {
          const pct = Number(fxSlider.value);
          fxValEl.textContent = `${pct}%`;
          this.gameState.setFxVolume(pct / 100);
        });
        fxSlider.addEventListener('change', () => {
          if (this.audio) this.audio.playClick();
        });
      }

      const testBossBtn = this.container.querySelector('#btn-test-boss-warning');
      if (testBossBtn) {
        const isBossPreviewActive = () =>
          this.audio && this.audio.desiredBgmKey === 'bgm_boss';

        const syncBossBtnLabel = () => {
          if (isBossPreviewActive()) {
            testBossBtn.classList.add('firing');
            testBossBtn.textContent = '[ STOP BOSS PREVIEW ]';
          } else {
            testBossBtn.classList.remove('firing');
            testBossBtn.textContent = '[ TEST BOSS WARNING ]';
          }
        };
        syncBossBtnLabel();

        testBossBtn.addEventListener('click', () => {
          if (!this.gameState.audioEnabled) {
            testBossBtn.textContent = '[ MASTER AUDIO MUTED ]';
            setTimeout(() => syncBossBtnLabel(), 1400);
            return;
          }
          if (!this.audio) return;

          if (isBossPreviewActive()) {
            // Restore current scene's BGM cleanly with smooth 1.0s crossfade
            const s = this.gameState.screen;
            if (s === SCREENS.TITLE) this.audio.playBGM('bgm_title', { fadeSeconds: 1.0 });
            else if (s === SCREENS.GAMEPLAY) this.audio.playBGM('bgm_stage1', { fadeSeconds: 1.0 });
            else if (s === SCREENS.GAME_OVER) this.audio.stopBGM(1.0);
            else this.audio.playBGM('bgm_hangar', { fadeSeconds: 1.0 });
            syncBossBtnLabel();
            return;
          }

          // Trigger full Boss Warning Siren (2.5s) -> 150 BPM Dark Synth Boss BGM!
          this.audio.triggerBossMusicSequence({
            fadeOutSeconds: 0.4,
            warningDurationMs: 2500,
            bossFadeInSeconds: 1.0,
          });
          testBossBtn.classList.add('firing');
          testBossBtn.textContent = '⚠ SIREN -> BOSS BGM...';
          setTimeout(() => {
            if (testBossBtn && isBossPreviewActive()) {
              testBossBtn.textContent = '[ STOP BOSS PREVIEW ]';
            }
          }, 2550);
        });
      }
    };

    this.els.btnTitleSettings.addEventListener('click', openSettings);
    this.els.btnHangarSettings.addEventListener('click', openSettings);
    this.els.btnGameplaySettings.addEventListener('click', openSettings);

    this.els.btnAudio.addEventListener('click', () => {
      const next = this.gameState.toggleAudio();
      if (next && this.audio) {
        this.audio.unlock();
        this.audio.playClick();
      }
    });

    this.els.btnCredits.addEventListener('click', () => {
      if (this.audio) this.audio.playHologramOpen('cyan');
      this._openModal(
        'PROJECT NOVA // CREDITS',
        `
          <div class="modal-row"><span>UNIVERSE &amp; DESIGN</span><strong>PROJECT NOVA TEAM</strong></div>
          <div class="modal-row"><span>3D ENGINE</span><strong style="color:#42ecff;">THREE.JS + VITE + BLENDER 5.3</strong></div>
          <div class="modal-row"><span>3D ASSETS</span><span>HANGAR BAY + VELOCITY V2 + TITAN + PHANTOM + 5 BOSSES</span></div>
          <div class="modal-row">
            <span>PORTFOLIO</span>
            <a
              class="credits-portfolio-link"
              href="${PORTFOLIO_URL}"
              target="_blank"
              rel="noopener noreferrer"
            >MORE BY RISSABSIDE &#x2197;</a>
          </div>
          <div class="modal-row"><span>VERSION</span><strong style="color:#ffe28a;">V1.5.0 &bull; &copy; 2026</strong></div>
        `
      );
    });

    this.els.modalClose.addEventListener('click', () => {
      if (this.audio) this.audio.playClick();
      this._closeModal();
    });
    this.els.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.els.modalBackdrop) {
        if (this.audio) this.audio.playClick();
        this._closeModal();
      }
    });
  }

  _openModal(title, bodyHTML) {
    this.els.modalTitle.textContent = title;
    this.els.modalBody.innerHTML = bodyHTML;
    this.els.modalBackdrop.classList.add('open');
  }

  _closeModal() {
    this.els.modalBackdrop.classList.remove('open');
  }

  _subscribeState() {
    this.gameState.on('screenChange', () => this._syncUI());
    this.gameState.on('shipSelected', () => this._syncUI());
    this.gameState.on('assemblyProgress', ({ progress }) => this._updateAssemblyVisuals(progress));
    this.gameState.on('launchConfirmed', () => this._showLaunchToast());
    this.gameState.on('audioChange', () => this._syncAudioUI());
    this.gameState.on('gameplayStatsChange', () => this._syncGameplayHUD());
    this.gameState.on('bossChange', () => this._syncBossHUD());
    this.gameState.on('buffsChange', () => this._syncBuffsHUD());
    this.gameState.on('phaseShiftChange', () => this._syncPhaseShiftHUD());
    this.gameState.on('progressionChange', () => this._syncProgressionUI());
    this.gameState.on('stageSelected', () => this._syncStageSelectorUI());
    this.gameState.on('pickupToast', ({ type, text }) => this._showPickupToast(type, text));
    this.gameState.on('resetToTitle', () => {
      this._hideLaunchToast();
      this._closeModal();
      this._syncUI();
    });
  }

  _syncUI() {
    const { screen, selectedShip, assemblyProgress } = this.gameState;

    this.els.layerTitle.classList.toggle('active', screen === SCREENS.TITLE);
    this.els.layerFlythrough.classList.toggle('active', screen === SCREENS.FLY_THROUGH);
    this.els.layerHangar.classList.toggle(
      'active',
      screen === SCREENS.HANGAR || screen === SCREENS.ASSEMBLING || screen === SCREENS.READY
    );
    this.els.layerGameplay.classList.toggle(
      'active',
      screen === SCREENS.GAMEPLAY || screen === SCREENS.GAME_OVER || screen === SCREENS.STAGE_CLEAR
    );
    this.els.layerGameOver.classList.toggle('active', screen === SCREENS.GAME_OVER);
    this.els.layerStageClear.classList.toggle('active', screen === SCREENS.STAGE_CLEAR);

    if (screen === SCREENS.GAMEPLAY || screen === SCREENS.GAME_OVER || screen === SCREENS.STAGE_CLEAR) {
      this._hideLaunchToast();
      this._closeModal();
      this.hideHoverTooltip();
      this._syncGameplayHUD();
      this._syncBossHUD();
      this._syncBuffsHUD();
      this._syncPhaseShiftHUD();
    }
    if (screen === SCREENS.GAME_OVER) {
      this._syncGameOverSummary();
    }
    if (screen === SCREENS.STAGE_CLEAR) {
      this._syncStageClearSummary();
    }

    for (const card of this.els.shipCards) {
      card.classList.toggle('selected', card.dataset.ship === selectedShip);
    }

    const selectedMeta = selectedShip ? SHIP_CLASSES[selectedShip] : null;
    const isUnlockedSelection = !selectedShip || Boolean(selectedMeta?.unlocked);
    const isTitanTheme = selectedShip === 'TITAN';
    const isPhantomTheme = selectedShip === 'PHANTOM';

    // Show Ship Upgrades panel cleanly via single .is-open class (defaults closed on mobile landscape, open on desktop)
    const inHangar =
      screen === SCREENS.HANGAR || screen === SCREENS.ASSEMBLING || screen === SCREENS.READY;
    if (inHangar && !this._wasInHangar) {
      this.upgradesPanelOpen = !this._isCompactViewport();
    } else if (!inHangar && this._wasInHangar) {
      this.upgradesPanelOpen = false;
    }
    this._wasInHangar = inHangar;

    if (this.els.shipUpgradesPanel) {
      this.els.shipUpgradesPanel.classList.toggle('theme-titan', isTitanTheme);
      this.els.shipUpgradesPanel.classList.toggle('theme-phantom', isPhantomTheme);
    }
    this._applyUpgradesPanelState();
    if (this.els.layerHangar) {
      this.els.layerHangar.classList.toggle('theme-titan', isTitanTheme);
      this.els.layerHangar.classList.toggle('theme-phantom', isPhantomTheme);
    }

    // Update 3D callout SVG line & dot colors to match active ship theme
    const lineColor = isTitanTheme ? '#ff7a33' : isPhantomTheme ? '#c84bff' : '#45e8ff';
    const dotColor = isTitanTheme ? '#ffb347' : isPhantomTheme ? '#e080ff' : '#6ef6ff';
    for (const poly of [this.els.lineAssembly, this.els.lineCraft, this.els.lineSystem]) {
      if (poly) poly.setAttribute('stroke', lineColor);
    }
    for (const dot of [this.els.dotAssembly, this.els.dotCraft, this.els.dotSystem]) {
      if (dot) dot.setAttribute('fill', dotColor);
    }

    this._syncProgressionUI();
    this._syncStageSelectorUI();

    if (!selectedShip) {
      // Standby in Hangar
      this.els.lockedBadge.className = 'locked-floating-badge';
      this.els.btnLaunch.disabled = true;
      if (this.els.cardStatusMap.VELOCITY) this.els.cardStatusMap.VELOCITY.textContent = '• ONLINE';
      if (this.els.cardStatusMap.TITAN) this.els.cardStatusMap.TITAN.textContent = '• ONLINE';
      if (this.els.cardStatusMap.PHANTOM) this.els.cardStatusMap.PHANTOM.textContent = '• ONLINE';

      this.els.coAsmTitle.textContent = 'HOLOGRAM STANDBY';
      this.els.coAsmSub.textContent = 'SELECT CLASS BELOW';
      this.els.coCraftTitle.textContent = 'VELOCITY • LV. 1';
      this.els.coCraftBar.style.width = '30%';
      this.els.coCraftBar.style.background = '#2ae2ff';
      this.els.coSysLine1.textContent = '• HANGAR BAY 01 ONLINE';
      this.els.coSysLine2.textContent = '• SELECT [VELOCITY], [TITAN] OR [PHANTOM]';

      this._paintSegments(0, 'standby');
      this.els.segCaption.textContent = 'SELECT [ VELOCITY ], [ TITAN ] OR [ PHANTOM ] TO INITIATE NANO-ASSEMBLY';
      return;
    }

    const meta = SHIP_CLASSES[selectedShip];

    if (meta.unlocked) {
      this.els.lockedBadge.className = 'locked-floating-badge';
      if (this.els.cardStatusMap.VELOCITY && selectedShip !== 'VELOCITY') {
        this.els.cardStatusMap.VELOCITY.textContent = '• ONLINE';
      }
      if (this.els.cardStatusMap.TITAN && selectedShip !== 'TITAN') {
        this.els.cardStatusMap.TITAN.textContent = '• ONLINE';
      }
      if (this.els.cardStatusMap.PHANTOM && selectedShip !== 'PHANTOM') {
        this.els.cardStatusMap.PHANTOM.textContent = '• ONLINE';
      }
      this.els.coCraftTitle.textContent = `${meta.name} • ${meta.code}`;
      this.els.coCraftBar.style.background = isTitanTheme
        ? '#ff6b10'
        : isPhantomTheme
          ? '#c84bff'
          : '#2ae2ff';
      this._updateAssemblyVisuals(assemblyProgress);
      this.els.btnLaunch.disabled = screen !== SCREENS.READY;
    } else {
      // PHANTOM Locked Preview
      const isPhantom = selectedShip === 'PHANTOM';
      this.els.lockedBadge.className = `locked-floating-badge visible ${isPhantom ? 'phantom' : ''}`;
      this.els.lockedBadgeSub.textContent = `${meta.code} ${meta.name} • ${meta.role}`;
      this.els.btnLaunch.disabled = true;
      if (this.els.cardStatusMap.VELOCITY) this.els.cardStatusMap.VELOCITY.textContent = '• ONLINE';
      if (this.els.cardStatusMap.TITAN) this.els.cardStatusMap.TITAN.textContent = '• ONLINE';

      this.els.coAsmTitle.textContent = 'BLUEPRINT LOCKED';
      this.els.coAsmSub.textContent = isPhantom ? 'STEALTH PROTOTYPE' : 'HEAVY ARMOR PROTOTYPE';
      this.els.coCraftTitle.textContent = `${meta.name} • ${meta.code}`;
      this.els.coCraftBar.style.width = '100%';
      this.els.coCraftBar.style.background = meta.accentHex;
      this.els.coSysLine1.textContent = `• ROLE: ${meta.role}`;
      this.els.coSysLine2.textContent = '• FABRICATION LOCKED';

      this._paintSegments(0, isPhantom ? 'locked-purple' : 'locked-red');
      this.els.segCaption.textContent = `LOCKED • ${meta.name} BLUEPRINT PREVIEW (${meta.role})`;
    }
  }

  _updateAssemblyVisuals(progress) {
    const shipId =
      this.gameState.selectedShip && SHIP_CLASSES[this.gameState.selectedShip]?.unlocked
        ? this.gameState.selectedShip
        : 'VELOCITY';
    const meta = SHIP_CLASSES[shipId];
    const isTitan = shipId === 'TITAN';
    const isPhantom = shipId === 'PHANTOM';
    const pct = Math.round(progress);
    const activeCardStatus = this.els.cardStatusMap[shipId];

    this._paintSegments(progress, isTitan ? 'titan' : isPhantom ? 'phantom' : 'velocity');

    if (pct >= 100) {
      if (activeCardStatus) activeCardStatus.textContent = '• READY 100%';
      this.els.coAsmTitle.textContent = 'NANO-ASSEMBLY COMPLETE';
      this.els.coAsmSub.textContent = 'HULL INTEGRITY: 100%';
      this.els.coCraftBar.style.width = '100%';
      this.els.coSysLine1.textContent = isTitan
        ? '• TRIPLE THRUSTERS IGNITED'
        : isPhantom
          ? '• VECTOR THRUSTERS IGNITED'
          : '• THRUSTERS IGNITED';
      this.els.coSysLine2.textContent = isTitan
        ? '• HEAVY CANNONS + MISSILES ARMED'
        : isPhantom
          ? '• RAILGUN + PHASE SHIFT ARMED'
          : '• FLIGHT SYSTEMS ONLINE';
      this.els.segCaption.textContent = `100% • ${meta.name} ASSEMBLED & READY TO LAUNCH`;
    } else {
      if (activeCardStatus) activeCardStatus.textContent = `• ASSEMBLING ${pct}%`;
      this.els.coAsmTitle.textContent = 'NANO-ASSEMBLY';
      this.els.coAsmSub.textContent = `IN PROGRESS: ${pct}%`;
      this.els.coCraftBar.style.width = `${Math.max(12, pct)}%`;

      if (pct >= 75) {
        this.els.coSysLine1.textContent = isTitan
          ? '• IGNITING SIEGE THRUSTERS'
          : isPhantom
            ? '• IGNITING VECTOR THRUSTERS'
            : '• IGNITING PLASMA THRUSTERS';
        this.els.coSysLine2.textContent = '• FINAL WELDING SEAL...';
      } else if (pct >= 40) {
        this.els.coSysLine1.textContent = isTitan
          ? '• ARMING MISSILE PODS'
          : isPhantom
            ? '• CALIBRATING RAILGUN LANCE'
            : '• SYSTEM CALIBRATION';
        this.els.coSysLine2.textContent = isTitan
          ? '• HEAVY PLATING ENGAGING...'
          : isPhantom
            ? '• PHASE CLOAK MATRIX ENGAGING...'
            : '• ARMOR ENGAGING...';
      } else {
        this.els.coSysLine1.textContent = '• SCANNING WIREFRAME';
        this.els.coSysLine2.textContent = '• SYNTHESIZING HULL ALLOY...';
      }
      this.els.segCaption.textContent = `${pct}% • ASSEMBLING ${meta.name} (${meta.role})`;
    }
  }

  _paintSegments(progress, mode) {
    const litCount = Math.round((progress / 100) * SEGMENT_COUNT);
    for (let i = 0; i < this.els.segTicks.length; i++) {
      const el = this.els.segTicks[i];
      el.className = 'seg-tick';
      if (mode === 'velocity') {
        if (i < litCount) {
          el.classList.add(progress >= 100 && i >= SEGMENT_COUNT - 4 ? 'lit-gold' : 'lit');
        }
      } else if (mode === 'titan') {
        if (i < litCount) {
          el.classList.add(progress >= 100 && i >= SEGMENT_COUNT - 4 ? 'lit-gold' : 'lit-titan');
        }
      } else if (mode === 'phantom') {
        if (i < litCount) {
          el.classList.add(progress >= 100 && i >= SEGMENT_COUNT - 4 ? 'lit-gold' : 'lit-phantom');
        }
      } else if (mode === 'locked-red' && i < 6) {
        el.classList.add('locked-red');
      } else if (mode === 'locked-purple' && i < 6) {
        el.classList.add('locked-purple');
      }
    }
  }

  _syncGameplayHUD() {
    const { hullHp, hullMaxHp, score, waveNumber, autoFire, currentStage } = this.gameState;
    const pct = Math.max(0, Math.min(100, Math.round((hullHp / Math.max(1, hullMaxHp)) * 100)));
    const stageNum = Math.max(1, Math.min(5, currentStage || 1));
    const stageMeta = STAGES[stageNum] || STAGES[1];

    if (this.els.gpStagePill) {
      this.els.gpStagePill.classList.toggle('stage-2', stageNum === 2);
      this.els.gpStagePill.classList.toggle('stage-3', stageNum === 3);
      this.els.gpStagePill.classList.toggle('stage-4', stageNum === 4);
      this.els.gpStagePill.classList.toggle('stage-5', stageNum === 5);
    }
    if (this.els.gpStageText) {
      const waveStr = String(Math.max(1, waveNumber)).padStart(2, '0');
      this.els.gpStageText.textContent = `${stageMeta.hudLabel} • WAVE ${waveStr}`;
    }
    if (this.els.gpHpFill) {
      this.els.gpHpFill.style.width = `${pct}%`;
      this.els.gpHpFill.classList.toggle('warn', pct <= 50 && pct > 25);
      this.els.gpHpFill.classList.toggle('danger', pct <= 25);
    }
    if (this.els.gpHpText) {
      this.els.gpHpText.textContent = `${Math.round(hullHp)} / ${Math.round(hullMaxHp)}`;
    }
    if (this.els.gpScoreValue) {
      this.els.gpScoreValue.textContent = String(Math.floor(score)).padStart(6, '0');
    }
    if (this.els.btnAutoFire) {
      this.els.btnAutoFire.classList.toggle('autofire-on', autoFire);
    }
    if (this.els.autoFireBtnText) {
      this.els.autoFireBtnText.textContent = autoFire ? 'AUTO-FIRE: ON' : 'AUTO-FIRE: OFF';
    }
  }

  _syncGameOverSummary() {
    const { score, enemiesDestroyed, waveNumber, lastRunRewards } = this.gameState;
    if (this.els.goFinalScore) {
      this.els.goFinalScore.textContent = String(Math.floor(score)).padStart(6, '0');
    }
    if (this.els.goHostiles) {
      this.els.goHostiles.textContent = String(enemiesDestroyed || 0);
    }
    if (this.els.goWave) {
      this.els.goWave.textContent = `WAVE ${String(Math.max(1, waveNumber)).padStart(2, '0')}`;
    }
    if (this.els.goCreditsEarned) {
      const cr = lastRunRewards?.creditsEarned ?? 0;
      this.els.goCreditsEarned.textContent = `+${cr.toLocaleString()} CR EARNED`;
    }
    if (this.els.goNewHighScore) {
      this.els.goNewHighScore.classList.toggle('visible', Boolean(lastRunRewards?.isNewHighScore));
    }
    if (this.els.btnRetryStage1) {
      const stageNum = Math.max(1, Math.min(5, this.gameState.currentStage || 1));
      this.els.btnRetryStage1.textContent = `RETRY STAGE ${stageNum}`;
    }
  }

  _syncBossHUD() {
    const {
      bossWarning,
      bossWarningTitle,
      bossWarningSub,
      bossActive,
      bossName,
      bossHp,
      bossMaxHp,
      bossPhase,
      currentStage,
      screen,
    } = this.gameState;
    const inStage = screen === SCREENS.GAMEPLAY;
    const isStage2 = currentStage === 2;
    const isStage3 = currentStage === 3;
    const isStage4 = currentStage === 4;
    const isStage5 = currentStage === 5;
    const stageMeta = STAGES[isStage5 ? 5 : isStage4 ? 4 : isStage3 ? 3 : isStage2 ? 2 : 1];

    if (this.els.bossWarningBanner) {
      this.els.bossWarningBanner.classList.toggle('visible', inStage && bossWarning);
      this.els.bossWarningBanner.classList.toggle('stage2-boss', isStage2);
      this.els.bossWarningBanner.classList.toggle('stage3-boss', isStage3);
      this.els.bossWarningBanner.classList.toggle('stage4-boss', isStage4);
      this.els.bossWarningBanner.classList.toggle('stage5-boss', isStage5);
    }
    if (this.els.bossWarningTitle) {
      this.els.bossWarningTitle.textContent = bossWarningTitle || stageMeta.bossWarningTitle;
    }
    if (this.els.bossWarningSub) {
      this.els.bossWarningSub.textContent = bossWarningSub || stageMeta.bossWarningSub;
    }

    if (this.els.bossHpHud) {
      this.els.bossHpHud.classList.toggle('visible', inStage && bossActive);
      this.els.bossHpHud.classList.toggle('stage2-boss', isStage2);
      this.els.bossHpHud.classList.toggle('stage3-boss', isStage3);
      this.els.bossHpHud.classList.toggle('stage4-boss', isStage4);
      this.els.bossHpHud.classList.toggle('stage5-boss', isStage5);
      this.els.bossHpHud.classList.toggle('phase2', bossPhase >= 2);
      this.els.bossHpHud.classList.toggle('phase3', (isStage3 || isStage4 || isStage5) && bossPhase >= 3);
    }

    if (bossActive) {
      const pct = Math.max(0, Math.min(100, Math.round((bossHp / Math.max(1, bossMaxHp)) * 100)));
      if (this.els.bossHpName) {
        this.els.bossHpName.textContent =
          bossName ||
          (isStage5
            ? 'DYSON CORE // SOLAR MEGASTRUCTURE'
            : isStage4
              ? 'CRYO LEVIATHAN // GLACIAL DREADNOUGHT'
              : isStage3
                ? 'NOVA SOVEREIGN // SINGULARITY CITADEL'
                : isStage2
                  ? 'ASTEROID CORE // DREADNOUGHT'
                  : 'VOID HARBINGER');
      }
      if (this.els.bossPhaseBadge) {
        if (isStage5) {
          this.els.bossPhaseBadge.textContent =
            bossPhase >= 3
              ? 'PHASE 3 // SUPERNOVA COLLAPSE'
              : bossPhase === 2
                ? 'PHASE 2 // CORONA OVERDRIVE'
                : 'PHASE 1 // SOLAR RING';
        } else if (isStage4) {
          this.els.bossPhaseBadge.textContent =
            bossPhase >= 3
              ? 'PHASE 3 // ABSOLUTE ZERO'
              : bossPhase === 2
                ? 'PHASE 2 // FROST RING'
                : 'PHASE 1 // GLACIAL HULL';
        } else if (isStage3) {
          this.els.bossPhaseBadge.textContent =
            bossPhase >= 3
              ? 'PHASE 3 // NOVA OVERDRIVE'
              : bossPhase === 2
                ? 'PHASE 2 // SINGULARITY HALO'
                : 'PHASE 1 // IMPERIAL CROWN';
        } else {
          this.els.bossPhaseBadge.textContent =
            bossPhase >= 2
              ? isStage2
                ? 'PHASE 2 // CORE OVERDRIVE'
                : 'PHASE 2 // ENRAGED'
              : 'PHASE 1';
        }
      }
      if (this.els.bossHpPct) this.els.bossHpPct.textContent = `${pct}%`;
      if (this.els.bossHpFill) this.els.bossHpFill.style.width = `${pct}%`;
    }
  }

  _syncStageClearSummary() {
    const { score, enemiesDestroyed, lastRunRewards, currentStage } = this.gameState;
    const stageNum = Math.max(1, Math.min(5, currentStage || 1));
    const stageMeta = STAGES[stageNum] || STAGES[1];
    const hasNext = stageNum <= 4;

    if (this.els.stageClearCard) {
      this.els.stageClearCard.classList.toggle('stage2-clear', stageNum === 2);
      this.els.stageClearCard.classList.toggle('stage3-clear', stageNum === 3);
      this.els.stageClearCard.classList.toggle('stage4-clear', stageNum === 4);
      this.els.stageClearCard.classList.toggle('stage5-clear', stageNum === 5);
    }
    if (this.els.scTrilogyBadge) {
      this.els.scTrilogyBadge.classList.toggle(
        'visible',
        stageNum === 3 || stageNum === 4 || stageNum === 5
      );
      this.els.scTrilogyBadge.classList.toggle('stage4-crest', stageNum === 4);
      this.els.scTrilogyBadge.classList.toggle('stage5-crest', stageNum === 5);
      if (stageNum === 5) {
        this.els.scTrilogyBadge.innerHTML =
          '&#9733; GRAND FINALE COMPLETE &bull; ALL 5 SECTORS LIBERATED &bull; TIER 5 DYSON TROPHY UNLOCKED &#9733;';
      } else if (stageNum === 4) {
        this.els.scTrilogyBadge.innerHTML =
          '&#9733; STAGE 4 CLEARED &bull; TIER 4 CRYO TROPHY UNLOCKED &#9733;';
      } else if (stageNum === 3) {
        this.els.scTrilogyBadge.innerHTML =
          '&#9733; STAGE 3 CLEARED &bull; TIER 3 TROPHY UNLOCKED &#9733;';
      }
    }
    if (this.els.btnNextStage) {
      this.els.btnNextStage.textContent =
        stageNum === 4
          ? 'NEXT STAGE: DYSON REACTOR \u203a'
          : stageNum === 3
            ? 'NEXT STAGE: CRYO ORBIT \u203a'
            : stageNum === 2
              ? 'NEXT STAGE: NOVA CORE \u203a'
              : 'NEXT STAGE: ASTEROID BELT \u203a';
      this.els.btnNextStage.classList.toggle('go-btn-next-nova', stageNum === 2);
      this.els.btnNextStage.classList.toggle('go-btn-next-cryo', stageNum === 3);
      this.els.btnNextStage.classList.toggle('go-btn-next-dyson', stageNum === 4);
    }

    if (this.els.scEyebrow) {
      this.els.scEyebrow.textContent = stageMeta.clearEyebrow;
    }
    if (this.els.scTitle) {
      this.els.scTitle.textContent = stageMeta.clearTitle;
    }
    if (this.els.scBonusLabel) {
      this.els.scBonusLabel.textContent = stageMeta.bonusLabel;
    }
    if (this.els.scBonusVal) {
      this.els.scBonusVal.textContent = `+${stageMeta.bonusScore.toLocaleString()}`;
    }
    if (this.els.scFinalScore) {
      this.els.scFinalScore.textContent = String(Math.floor(score)).padStart(6, '0');
    }
    if (this.els.scHostiles) {
      this.els.scHostiles.textContent = String(enemiesDestroyed || 0);
    }
    if (this.els.scCreditsEarned) {
      const cr = lastRunRewards?.creditsEarned ?? 0;
      this.els.scCreditsEarned.textContent = `+${cr.toLocaleString()} CR EARNED`;
    }
    if (this.els.scNewHighScore) {
      this.els.scNewHighScore.classList.toggle('visible', Boolean(lastRunRewards?.isNewHighScore));
    }
    if (this.els.btnNextStage) {
      this.els.btnNextStage.style.display = hasNext ? '' : 'none';
    }
    if (this.els.scActions) {
      this.els.scActions.classList.toggle('has-next', hasNext);
    }
  }

  _syncProgressionUI() {
    const { credits, highScore, upgrades } = this.gameState;
    const eff = this.gameState.getEffectiveStats();
    const shipMeta = SHIP_CLASSES[eff.shipId] || SHIP_CLASSES.VELOCITY;

    if (this.els.hangarCreditsVal) {
      this.els.hangarCreditsVal.textContent = `${credits.toLocaleString()} CR`;
    }
    if (this.els.hangarHighScoreVal) {
      this.els.hangarHighScoreVal.textContent = `BEST ${String(highScore).padStart(6, '0')}`;
    }
    if (this.els.upgPanelSub) {
      this.els.upgPanelSub.textContent = `${shipMeta.name} MK-I`;
    }
    if (this.els.upgShipSpecLine) {
      this.els.upgShipSpecLine.textContent = eff.hasMissiles
        ? `${shipMeta.weaponLabel} • ${eff.missileDamage} MSL DMG`
        : eff.hasRailgun
          ? `${shipMeta.weaponLabel} • ${eff.railgunDamage} RAIL DMG`
          : `${shipMeta.weaponLabel} • ${eff.fireInterval.toFixed(2)}s FIRE`;
    }

    const effectiveVals = {
      hull: `${eff.maxHp} HP`,
      weapon: `${eff.laserDamage} DMG`,
      thruster: `${eff.thrusterMult.toFixed(2)}x`,
    };

    for (const stat of Object.values(UPGRADE_CONFIG.stats)) {
      const lv = upgrades[stat.key] ?? 1;
      const cost = this.gameState.getUpgradeCost(stat.key);

      const valEl = this.container.querySelector(`#upg-val-${stat.key}`);
      if (valEl) {
        valEl.textContent = `LV.${lv} • ${effectiveVals[stat.key]}`;
      }

      const pipsWrap = this.container.querySelector(`#upg-pips-${stat.key}`);
      if (pipsWrap) {
        for (const pip of pipsWrap.querySelectorAll('.upg-pip')) {
          const pipLv = Number(pip.dataset.lv);
          pip.classList.toggle('filled', pipLv <= lv);
          pip.classList.toggle('maxed', lv >= UPGRADE_CONFIG.maxLevel);
        }
      }

      const btn = this.container.querySelector(`#btn-upg-${stat.key}`);
      if (btn) {
        if (cost === null) {
          btn.textContent = 'MAX';
          btn.disabled = true;
          btn.classList.add('is-max');
          btn.classList.remove('can-afford');
        } else {
          btn.textContent = `UPGRADE • ${cost} CR`;
          const affordable = credits >= cost;
          btn.disabled = !affordable;
          btn.classList.remove('is-max');
          btn.classList.toggle('can-afford', affordable);
        }
      }
    }

    this._syncStageSelectorUI();
  }

  _syncStageSelectorUI() {
    const {
      selectedStage,
      stage1Cleared,
      stage2Cleared,
      stage3Cleared,
      stage4Cleared,
      stage5Cleared,
      stage2Unlocked,
      stage3Unlocked,
      stage4Unlocked,
      stage5Unlocked,
    } = this.gameState;
    const stg2Unlocked = Boolean(stage1Cleared || stage2Unlocked || stage2Cleared || stage3Cleared || stage4Cleared || stage5Cleared);
    const stg3Unlocked = Boolean(stage2Cleared || stage3Unlocked || stage3Cleared || stage4Cleared || stage5Cleared);
    const stg4Unlocked = Boolean(stage3Cleared || stage4Unlocked || stage4Cleared || stage5Cleared);
    const stg5Unlocked = Boolean(stage4Cleared || stage5Unlocked || stage5Cleared);

    if (this.els.btnStage1) {
      this.els.btnStage1.classList.toggle('active', selectedStage === 1);
      this.els.btnStage1.classList.toggle('cleared', Boolean(stage1Cleared));
    }
    if (this.els.btnStage2) {
      this.els.btnStage2.classList.toggle('locked', !stg2Unlocked);
      this.els.btnStage2.classList.toggle('active', stg2Unlocked && selectedStage === 2);
      this.els.btnStage2.classList.toggle('cleared', Boolean(stage2Cleared));
      this.els.btnStage2.title = stg2Unlocked
        ? 'Select Stage 2: Asteroid Belt'
        : 'Clear Stage 1 (Void Harbinger) to unlock Stage 2';
    }
    if (this.els.stage2Lock) {
      this.els.stage2Lock.style.display = stg2Unlocked ? 'none' : '';
    }
    if (this.els.btnStage3) {
      this.els.btnStage3.classList.toggle('locked', !stg3Unlocked);
      this.els.btnStage3.classList.toggle('active', stg3Unlocked && selectedStage === 3);
      this.els.btnStage3.classList.toggle('cleared', Boolean(stage3Cleared));
      this.els.btnStage3.title = stg3Unlocked
        ? 'Select Stage 3: Nova Core'
        : 'Clear Stage 2 (Asteroid Core) to unlock Stage 3';
    }
    if (this.els.stage3Lock) {
      this.els.stage3Lock.style.display = stg3Unlocked ? 'none' : '';
    }
    if (this.els.btnStage4) {
      this.els.btnStage4.classList.toggle('locked', !stg4Unlocked);
      this.els.btnStage4.classList.toggle('active', stg4Unlocked && selectedStage === 4);
      this.els.btnStage4.classList.toggle('cleared', Boolean(stage4Cleared));
      this.els.btnStage4.title = stg4Unlocked
        ? 'Select Stage 4: Cryo Orbit'
        : 'Clear Stage 3 (Nova Sovereign) to unlock Stage 4';
    }
    if (this.els.stage4Lock) {
      this.els.stage4Lock.style.display = stg4Unlocked ? 'none' : '';
    }
    if (this.els.btnStage5) {
      this.els.btnStage5.classList.toggle('locked', !stg5Unlocked);
      this.els.btnStage5.classList.toggle('active', stg5Unlocked && selectedStage === 5);
      this.els.btnStage5.classList.toggle('cleared', Boolean(stage5Cleared));
      this.els.btnStage5.title = stg5Unlocked
        ? 'Select Stage 5: Dyson Reactor (Grand Finale)'
        : 'Clear Stage 4 (Cryo Leviathan) to unlock Stage 5';
    }
    if (this.els.stage5Lock) {
      this.els.stage5Lock.style.display = stg5Unlocked ? 'none' : '';
    }
  }

  setActiveCameraPreset(presetId) {
    for (const btn of this.els.camPresetBtns || []) {
      btn.classList.toggle('active', presetId && btn.dataset.preset === presetId);
    }
  }

  showStageLockedHint(stageNum = 2) {
    if (!this.els.segCaption) return;
    const n = Number(stageNum);
    this.els.segCaption.textContent =
      n >= 5
        ? 'LOCKED • CLEAR STAGE 4 (CRYO LEVIATHAN) TO UNLOCK STAGE 5: DYSON REACTOR'
        : n === 4
          ? 'LOCKED • CLEAR STAGE 3 (NOVA SOVEREIGN) TO UNLOCK STAGE 4: CRYO ORBIT'
          : n === 3
            ? 'LOCKED • CLEAR STAGE 2 (ASTEROID CORE) TO UNLOCK STAGE 3: NOVA CORE'
            : 'LOCKED • CLEAR STAGE 1 (VOID HARBINGER) TO UNLOCK STAGE 2: ASTEROID BELT';
    if (this._stageHintTimer) clearTimeout(this._stageHintTimer);
    this._stageHintTimer = setTimeout(() => {
      if (this.gameState.screen === SCREENS.ASSEMBLING || this.gameState.screen === SCREENS.READY) {
        this._updateAssemblyVisuals(this.gameState.assemblyProgress);
      } else if (!this.gameState.selectedShip) {
        this.els.segCaption.textContent = 'SELECT [ VELOCITY ], [ TITAN ] OR [ PHANTOM ] TO INITIATE NANO-ASSEMBLY';
      }
    }, 2400);
  }

  _syncBuffsHUD() {
    const { buffs, screen } = this.gameState;
    const inStage = screen === SCREENS.GAMEPLAY;

    const shieldOn = inStage && buffs.shieldHits > 0 && buffs.shieldTime > 0;
    if (this.els.buffPillShield) {
      this.els.buffPillShield.classList.toggle('visible', shieldOn);
    }
    if (shieldOn) {
      const hitLabel = buffs.shieldHits === 1 ? '1 HIT' : `${buffs.shieldHits} HITS`;
      if (this.els.buffShieldText) this.els.buffShieldText.textContent = `SHIELD: ${hitLabel}`;
      if (this.els.buffShieldTime) this.els.buffShieldTime.textContent = `${buffs.shieldTime.toFixed(1)}s`;
      if (this.els.buffShieldFill) {
        const pct = Math.max(0, Math.min(100, (buffs.shieldTime / Math.max(1, buffs.shieldMaxTime)) * 100));
        this.els.buffShieldFill.style.width = `${pct}%`;
      }
    }

    const spreadOn = inStage && buffs.spreadTime > 0;
    if (this.els.buffPillSpread) {
      this.els.buffPillSpread.classList.toggle('visible', spreadOn);
    }
    if (spreadOn) {
      if (this.els.buffSpreadTime) this.els.buffSpreadTime.textContent = `${buffs.spreadTime.toFixed(1)}s`;
      if (this.els.buffSpreadFill) {
        const pct = Math.max(0, Math.min(100, (buffs.spreadTime / Math.max(1, buffs.spreadMaxTime)) * 100));
        this.els.buffSpreadFill.style.width = `${pct}%`;
      }
    }
  }

  _syncPhaseShiftHUD() {
    const { phaseShift, screen } = this.gameState;
    const show = screen === SCREENS.GAMEPLAY && Boolean(phaseShift?.available);

    if (this.els.gpPhaseHintSep) {
      this.els.gpPhaseHintSep.style.display = show ? '' : 'none';
    }
    if (this.els.gpPhaseHintText) {
      this.els.gpPhaseHintText.style.display = show ? '' : 'none';
    }

    const btn = this.els.btnPhaseShift;
    if (!btn) return;
    btn.classList.toggle('visible', show);
    if (!show) return;

    const isActive = Boolean(phaseShift.active);
    const isCooldown = !isActive && phaseShift.cooldown > 0;
    btn.classList.toggle('is-active', isActive);
    btn.classList.toggle('is-cooldown', isCooldown);

    if (this.els.phaseBtnStatus) {
      if (isActive) {
        this.els.phaseBtnStatus.textContent = `ACTIVE ${phaseShift.activeTime.toFixed(1)}s`;
      } else if (isCooldown) {
        this.els.phaseBtnStatus.textContent = `${phaseShift.cooldown.toFixed(1)}s`;
      } else {
        this.els.phaseBtnStatus.textContent = 'READY';
      }
    }

    if (this.els.phaseBtnFill) {
      if (isActive) {
        const pct = Math.max(
          0,
          Math.min(100, (phaseShift.activeTime / Math.max(0.1, phaseShift.activeMax)) * 100)
        );
        this.els.phaseBtnFill.style.width = `${pct}%`;
      } else if (isCooldown) {
        const pct = Math.max(
          0,
          Math.min(100, (1 - phaseShift.cooldown / Math.max(0.1, phaseShift.cooldownMax)) * 100)
        );
        this.els.phaseBtnFill.style.width = `${pct}%`;
      } else {
        this.els.phaseBtnFill.style.width = '100%';
      }
    }
  }

  _showPickupToast(type, text) {
    const el = this.els.gpPickupToast;
    if (!el) return;
    el.textContent = text;
    el.className = `gp-pickup-toast type-${type || 'HEAL'}`;
    // Force reflow so rapid consecutive pickups replay the crisp pop-up animation
    void el.offsetWidth;
    el.classList.add('show');
    if (this._pickupTimer) clearTimeout(this._pickupTimer);
    this._pickupTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 1300);
  }

  _showLaunchToast() {
    const shipId = this.gameState.selectedShip || 'VELOCITY';
    const meta = SHIP_CLASSES[shipId] || SHIP_CLASSES.VELOCITY;
    const stageNum = Math.max(1, Math.min(5, this.gameState.selectedStage || 1));
    const stageMeta = STAGES[stageNum] || STAGES[1];
    if (this.els.launchToastTitle) {
      this.els.launchToastTitle.textContent = `${meta.name} CONFIRMED // LAUNCHING ${stageMeta.hudLabel}`;
    }
    if (this.els.launchToastSub) {
      this.els.launchToastSub.textContent =
        shipId === 'TITAN'
          ? `HEAVY CANNONS & HOMING MISSILES ONLINE — ENTERING STAGE ${stageNum}`
          : shipId === 'PHANTOM'
            ? `RAILGUN LANCE & PHASE SHIFT ONLINE — ENTERING STAGE ${stageNum}`
            : `INTERCEPTOR SYSTEMS VERIFIED — ENTERING STAGE ${stageNum}: ${stageMeta.shortName}`;
    }
    this.els.launchToast.classList.add('visible');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this._hideLaunchToast(), 4500);
  }

  _hideLaunchToast() {
    this.els.launchToast.classList.remove('visible');
  }

  // ===========================================================================
  // PWA Install (Web-First + Optional Install) & Victory Share Result
  // ===========================================================================

  _subscribePWA() {
    if (!this.pwaInstall) return;
    this.pwaInstall.subscribe((state) => this._syncPWAInstallUI(state));
  }

  _syncPWAInstallUI(state) {
    const show = Boolean(state && state.showInstallButton && !state.isStandalone);
    for (const btn of this.els.pwaInstallBtns || []) {
      btn.classList.toggle('visible', show);
      btn.setAttribute('aria-hidden', String(!show));
      btn.title = state?.isIosSafari
        ? 'Install PROJECT NOVA on iOS Safari'
        : 'Install PROJECT NOVA App (Fullscreen Landscape)';
    }
    const modalBtn = this.container.querySelector('#btn-modal-pwa-install');
    if (modalBtn && (!show || state?.isStandalone)) {
      const row = modalBtn.closest('.modal-row');
      if (row) {
        row.innerHTML =
          '<span>APP MODE</span><strong style="color:#42ecff;">INSTALLED (FULLSCREEN PWA)</strong>';
      }
    }
  }

  async _handleInstallClick() {
    if (!this.pwaInstall) return;
    const res = await this.pwaInstall.triggerInstall();
    if (res.outcome === 'accepted') {
      this.showGlobalToast('PROJECT NOVA INSTALLED!');
    } else if (res.outcome === 'ios-guide') {
      if (this.audio) this.audio.playHologramOpen('cyan');
      this._openModal(
        'INSTALL PROJECT NOVA // iOS SAFARI',
        `
          <div class="modal-row modal-row-stack">
            <span>STEP 1 // OPEN SHARE MENU</span>
            <span class="ios-install-tip">Tap the <strong>Share (&#x2399;)</strong> button in Safari&apos;s toolbar.</span>
          </div>
          <div class="modal-row modal-row-stack">
            <span>STEP 2 // ADD TO HOME SCREEN</span>
            <span class="ios-install-tip">Select <strong>&ldquo;Add to Home Screen&rdquo;</strong> to launch in Fullscreen Landscape mode &amp; play offline.</span>
          </div>
        `
      );
    }
  }

  _buildShareResultText() {
    const stageNum = Math.max(1, Math.min(5, this.gameState.currentStage || 1));
    const stageMeta = STAGES[stageNum] || STAGES[1];
    const rawShip = this.gameState.selectedShip;
    const shipId = rawShip && SHIP_CLASSES[rawShip] ? rawShip : 'VELOCITY';
    const scoreStr = Math.floor(this.gameState.score || 0).toLocaleString();

    return [
      'PROJECT NOVA // MISSION CLEARED!',
      `STAGE: ${stageMeta.hudLabel}`,
      `SHIP: ${shipId}`,
      `SCORE: ${scoreStr}`,
      `PLAY MORE: ${PORTFOLIO_URL}`,
    ].join('\n');
  }

  async _copyTextToClipboard(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback to execCommand below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  async _shareVictoryResult() {
    const shareText = this._buildShareResultText();

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'PROJECT NOVA // Mission Result',
          text: shareText,
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return;
        }
        // Fall through to Clipboard fallback if native share fails
      }
    }

    const copied = await this._copyTextToClipboard(shareText);
    this.showGlobalToast(copied ? 'COPIED TO CLIPBOARD!' : 'RESULT READY TO SHARE');
  }

  showGlobalToast(message) {
    const el = this.els.globalToast;
    if (!el) return;
    el.textContent = message;
    el.classList.remove('visible');
    void el.offsetWidth;
    el.classList.add('visible');
    if (this._globalToastTimer) clearTimeout(this._globalToastTimer);
    this._globalToastTimer = setTimeout(() => {
      el.classList.remove('visible');
    }, 2400);
  }
}
