# PROJECT NOVA — Game Design Document (Master Blueprint)

> **Tagline:** *Collect Energy. Evolve Your Ship. Survive the Nova.*

## 1. Overview & Vision
- **Title:** PROJECT NOVA
- **Platform:** Roblox (PC, Mobile, Tablet, Console/Gamepad)
- **Genre:** 2.5D Horizontal Side-Scrolling Arcade Space Shooter (`1–4 Player Co-op` + `Roguelite Evolution`)
- **Arena & Camera (2.5D Horizontal Pivot):**
  - **Horizontal Arena:** `64 × 44` Studs (`X` horizontal flight axis, `Z` vertical/lane depth axis on the `Y = 0` plane). Players spawn on the **left** facing **right (`+X`)**, fire toward **`+X`**, enemies spawn off the **right edge** advancing **left (`-X`)**, and parallax starfields scroll right-to-left.
  - **2.5D Side-Top Camera (~15° tilt):** Elevated side-top angle showing 3D ship silhouette depth and crisp roll/banking when dodging up and down.
  - **Soft-Bounce Arena Bounds:** Contacting the top/bottom/left/right arena edges smoothly bounces the ship back into the lane instead of dealing instant death.
- **Visual Direction:** **Arcade Sci-Fi** — Vibrant neon colors, crisp silhouettes, high-impact visual feedback, and strictly original universe/ships/bosses (inspired by the tactical power-up spirit of classic shmups like *Gradius*, with 100% original IP, naming, visuals, audio, and UI).
- **Target Audience ("Low Floor, High Ceiling"):**
  - **Ages 6–8 (Low Floor):** Instant pickup-and-play fun, auto-firing primary weapons, forgiving circular core hitboxes, icon-driven upgrades, shared team progress, and no punishing "spectator Game Over" screens.
  - **Classic Arcade Veterans (High Ceiling):** Precision bullet-grazing bonuses, tactical branching Level 4/5 ship evolutions, adaptive playstyle builds, and flawless team synergy multipliers.

---

## 2. Ship Classes (3 Distinct Archetypes)
No single ship outclasses the others everywhere; each excels in distinct combat situations and team roles:

| ID | Ship Class | Role & Feel | Signature Evolutions & Abilities |
| :--- | :--- | :--- | :--- |
| **01** | **VELOCITY** | **Speed / Evasion**<br>Agile, compact twin-engine interceptor built for dodging and momentum. | • **Dash Drive:** Burst mobility & quick repositioning.<br>• **Afterimage:** Energy decoys / trail strikes.<br>• **Chain Boost:** Stacking speed & fire-rate from continuous orb/graze chains.<br>• **Nova Rush (Ultimate):** High-velocity energy blitz. |
| **02** | **TITAN** | **Defense / Vanguard**<br>Stable armored gunship built to absorb pressure and protect the squad. | • **Energy Shield:** Regenerating front/omni barrier.<br>• **Reflect Field:** Deflects/converts incoming energy hazards.<br>• **Guardian Core:** Projects protective shields onto nearby teammates.<br>• **Fortress Mode (Ultimate):** Temporary heavy siege & team bastion state. |
| **03** | **PHANTOM** | **Tech / Tactical Control**<br>Experimental utility craft built around field control, combos, and team amplification. | • **Energy Link:** Tethers to an ally, amplifying shared fire/charge.<br>• **Gravity Field:** Warps enemy/projectile/orb movement in a zone.<br>• **Echo Clone:** Autonomous holographic support wingman.<br>• **Dimension Shift (Ultimate):** Phase-shift tactical ability. |

---

## 3. Core Gameplay Loop (`Collect -> Charge -> Evolve`)

1. **Collect:** Defeat enemy waves, clear stage hazards, and complete micro-objectives to spawn glowing **Energy Orbs** (pulled smoothly inside each ship's magnet radius).
2. **Charge:** Filling the squad's Energy Charge bar advances the ship through **Levels 1 to 5** during the run.
3. **Evolve:** Each level unlocks class-specific upgrades, culminating in branching tactical choices so no two runs feel identical.

### Run Evolution Progression (Levels 1–5)
- **Level 1:** Base Ship configuration (auto-fire primary + core class passive).
- **Level 2:** Unlock Secondary / Support Weapon or Utility module.
- **Level 3:** Class Efficiency Upgrade (enhances speed, shield capacity, or tech cooldowns).
- **Level 4 (Branching Evolution Choice):** Choose **1 of 2** distinct Evolution paths (e.g., *Solo Mobility/Offense* vs. *Team Synergy/Control*). Players cannot unlock every upgrade in a single run, creating meaningful build variety.
- **Level 5:** Unlock Class **Ultimate Ability** (*Nova Rush*, *Fortress Mode*, or *Dimension Shift*).

### Adaptive Evolution
- Run telemetry subtly weights Level 4 /随机 Evolution offerings toward how the player actually flies:
  - Constant movement & orb chaining → Mobility / Chain evolutions.
  - Reviving & shielding allies → Team Support evolutions.
  - High bullet-grazing & close-range play → High-Risk / High-Reward offensive evolutions.

---

## 4. Stage Pacing & World Events
Each run flows through 3 distinct rhythmic phases, punctuated by special timed anomalies:
1. **STAGE 1 — Exploration:** Accessible opening pace; teaches enemy movement patterns, basic obstacles, and fuels the first Level 2–3 upgrades.
2. **STAGE 2 — Challenge:** Dynamic scrolling hazards, shifting lanes, mid-stage special events, and the pivotal **Level 4 Branching Evolution** choice.
3. **STAGE 3 — Boss Encounter:** Climactic multi-phase Boss testing pattern recognition and class abilities. **Boss Design Rule:** Every boss attack must feature clear visual/audio telegraphs and readable dodge lanes—never cheap, unreactable, or invisible hits.
4. **NOVA ALERT — 5-Minute World Event Boss (*Cosmic Anomaly*):**
   - Timed `05:00` countdown special boss encounters (e.g., Minor Events every 5–10 min, Major Event Boss every 15–20 min, tuned via playtesting) with contribution-based rewards.

---

## 5. Accessibility, Co-op & Fun Balance Rules

### A. Controls & Auto-Fire
- **Auto-Fire Primary Weapon:** Enabled by default across all devices so players focus on dodging, positioning, orb collection, and timing their active Ability/Ultimate.
- **Mobile Relative Touch Drag (Left-Side Thumb Zone):** 1:1 relative delta dragging on the left side of the touchscreen with a slight **forward/upward thumb offset** so a child's thumb never hides their ship or hitbox, paired with ergonomic Ability/Ultimate controls on the right and **Auto-Fire** always active.

### B. Forgiving Core Hitbox + Veteran "Graze Ring"
- **Inner Core Hitbox:** Intentionally compact circular hitbox centered at `ShipRoot` (`Y = 0`), making narrow dodges feel fair and heroic for 6–8 year olds.
- **Outer Graze Ring:** Skimming close to enemy projectiles without touching the inner core sparks an electric graze cue, rapidly charges the **Ultimate / Ability meter**, and increments the **Chain Multiplier** for high-skill arcade veterans.

### C. Shared Team Energy
- **100% Shared Charge:** Every collected Energy Orb grants **100% of its Evolution Charge value to all 1–4 teammates**, preventing fast `VELOCITY` ships from starving slower `TITAN` teammates.
- **Collector Micro-Bonus:** The player who physically scoops the orb receives a small personal score pop and brief micro-speed/thruster flair.

### D. Co-op "Rescue Pod" Revive (Zero Spectator Boredom)
- Taking fatal damage never kicks a player to a passive Game Over screen while teammates keep playing.
- Downed ships eject into a slow-drifting **Hologram Rescue Pod** (retaining a light emergency peashooter). Any living teammate flying through the pod's rescue ring for **1.5 seconds** revives them back into action with temporary spawn shields.
- **Veteran Incentive:** Completing stages with zero downs preserves Overdrive streaks and awards a **Flawless Team Survival Bonus**.

### E. Safe Mid-Run Level 4 Evolution Picker
- Because 4-player Co-op cannot pause the entire server when one player hits Level 4:
  - Opening the Evolution Picker wraps the ship in a **4-second Evolution Stasis Shield** (invulnerable + gentle auto-hover inside safe arena bounds).
  - Presents **2 large, color-coded, icon-first cards** (minimal text, instant visual comprehension for ages 6–8).
  - Includes a **5-second Smart Auto-Pick** timer so young or distracted players automatically receive a recommended Evolution without stalling.

### F. Co-op Reward Fairness Rule (No Co-op Penalty)
- **100% Base Reward for ALL Squad Sizes (1, 2, 3, or 4 Players):** Playing with friends is never penalized.
- **Co-op Synergy Bonus (`+10%` to `+25%`):** Awarded for team revives, shield/link assists, and full-squad survival.
- **Difficulty Scaling:** Co-op challenge scales through **Boss HP, enemy wave density, and team-combo objectives** rather than reducing player payouts. Personal MVP/contribution milestones are tracked alongside team rewards.

### G. Dual Currency & Fair Monetization
1. **Run Energy (Session Currency):** Collected via Energy Orbs during a run to evolve from Level 1 to 5; resets at the end of every run to keep roguelite builds fresh.
2. **Nova Crystal (Permanent Currency):** Earned from stage clears, bosses, daily missions, and events. Used to unlock new ship classes, ship variants, and cosmetics (**non-pay-to-win**; core ship classes and gameplay power are always earnable through play, alongside optional **Ship Mastery** cosmetic trails/skins).

### H. Visual Hierarchy (Preventing 4-Player "Visual Soup")
- **Top Layer — Enemy Hazards & Projectiles:** High-contrast warm danger hues (Hot Red, Magenta, Orange-Red with bright white cores) that always read clearly over the background.
- **Mid Layer — Pickups & Telegraphs:** Distinct Gold / Emerald Energy Orbs with subtle magnet rings; clear floor lane warnings before Boss beams.
- **Player vs. Teammate VFX:** The local player's ship, hitbox indicator ring, and projectiles render at **100% opacity**; **teammates' projectiles, clones, and afterimages automatically render at `35%–45%` opacity** on each client so 4-player firepower never blinds anyone.
