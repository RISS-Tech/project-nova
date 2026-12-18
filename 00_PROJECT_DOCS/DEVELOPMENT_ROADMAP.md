# PROJECT NOVA — Development Roadmap & Technical Architecture

## 1. Development Philosophy: Greybox-First Vertical Slice
- **Validate the "30 Seconds of Fun" First:** Before spending time sculpting high-detail meshes or uploading permanent assets to Roblox Open Cloud, we build and playtest the complete core loop (`Move -> Auto-Fire -> Graze -> Collect Energy Orbs -> Evolve`) using clean neon **Greybox shapes** inside Roblox Studio.
- **Guided Workflow:** Every milestone is executed one focused step at a time—plan, implement, verify in Play Mode / viewport, and review with the Game Designer before advancing.

---

## 2. `NOVA Core` Technical Architecture

### Core Engine Rules
1. **Zero Server Bullet Parts (High-Performance Replication):**
   - Never instantiate or replicate server `Part` objects or `.Touched` listeners for bullets or Energy Orbs.
   - All projectiles, orbs, and hit sparks are pooled on the **Client** via `ObjectPool.luau` and batch-updated every frame using **`workspace:BulkMoveTo()`**.
   - The Server broadcasts lightweight spawn descriptors (`{waveId, patternId, seed, origin, timestamp}`) over `RemoteEvent` / `UnreliableRemoteEvent` and validates enemy damage, player hits, and orb pickups **mathematically** using shared `CollisionMath.luau` + sanity bounds.
2. **Strict 2D Gameplay Plane (`Y = 0`) + Treadmill Scrolling around `(0, 0, 0)`:**
   - Ships, hitboxes, bullets, hazards, and orbs operate strictly on the `(X, Z)` plane at **`Y = 0`**.
   - Rather than flying ships tens of thousands of studs through `Workspace` (which causes floating-point jitter), the arena stays centered at **`(0, 0, 0)`** while starfields, space-station props, obstacles, and enemy waves scroll **`+Z` (downward on screen)** past the ships.
3. **High-Altitude Narrow-FOV 2.5D Camera (`20°–25°`):**
   - Uses a top-down narrow-FOV perspective camera (`FieldOfView = 22°`) positioned high on `+Y` looking at `(0, 0, 0)` with `-Z` at the top of the screen. *(Compatible with all live published Roblox servers today, unlike Studio-Beta-only Orthographic mode.)*
   - Dynamically calculates camera height from `Camera.ViewportSize` so `16:9` PC monitors, `4:3` iPads, and `19.5:9` mobile phones all frame the exact same playable **`ArenaBounds`** rectangle without clipping side lanes.
4. **Zero Humanoid Overhead (`Players.CharacterAutoLoads = false`):**
   - Disabled on server boot during combat runs so default R15 avatars, Humanoid state machines, and default Roblox Jump/Thumbstick GUIs never load or consume frame time.
5. **Modern Roblox Platform APIs:**
   - **Input:** Roblox **Input Action System** (`InputContext` / `InputAction` / `InputBinding`) + `UserInputService.PreferredInput` + custom 1:1 Mobile Relative Touch Drag (`+Z` finger offset).
   - **Audio:** Modular Roblox **Audio API** (`AudioPlayer` → `Wire` → `AudioDeviceOutput`).

---

### Luau Folder & ModuleScript Layout

```text
ReplicatedStorage
├── NovaShared/
│   ├── Config/
│   │   ├── GameConstants.luau        -- ArenaBounds, Y=0 plane, Co-op bonus rules, Orb magnet radius
│   │   ├── ShipConfigs.luau          -- Data-driven stats, HitboxRadius, GrazeRadius (VELOCITY/TITAN/PHANTOM)
│   │   ├── EvolutionDefs.luau        -- Lv 1–5 upgrades, Lv 4 branching cards, Adaptive weights
│   │   └── StageDefs.luau            -- Wave timelines (Stage 1 Exploration -> Stage 2 -> Stage 3 Boss)
│   ├── Core/
│   │   ├── CollisionMath.luau        -- Deterministic 2D circle/AABB/segment intersection math
│   │   ├── ObjectPool.luau           -- Pre-warmed instance pool for bullets, orbs, & VFX
│   │   └── Signal.luau               -- Lightweight typed Luau signal utility
│   └── Net/
│       └── Remotes.luau              -- Centralized RemoteEvent & UnreliableRemoteEvent registry
├── InputContexts/
│   ├── GameplayInputContext          -- Move, Ability/Dash, Ultimate bindings
│   └── EvolutionUIContext            -- Card 1 / Card 2 selection bindings
└── Assets/
    ├── Ships/                        -- Greybox & Blender ShipVisual models (Ship_Velocity, etc.)
    ├── Projectiles/                  -- Pooled laser/bullet MeshParts
    ├── Orbs/                         -- Pooled Energy Orb visuals
    └── Enemies/                      -- Pooled enemy & Boss visuals

ServerScriptService
└── NovaServer/
    ├── Bootstrap.server.luau         -- Sets CharacterAutoLoads = false, initializes all server services
    └── Services/
        ├── SessionManager.luau       -- 1–4 player run lifecycle, Rescue Pod 1.5s revive state
        ├── ShipStateService.luau     -- Authoritative HP/Shields, Stasis Shield, position bounds validation
        ├── EnergyService.luau        -- Orb registry, 100% Shared Team Energy + collector bonus, Lv 1–5 charge
        ├── EvolutionService.luau     -- Rolls Lv 4 2-card choices, 5s smart auto-pick, applies upgrade mods
        ├── StageDirector.luau        -- Treadmill wave spawner, Boss state machine, 5:00 Event Boss alerts
        ├── RewardService.luau        -- 100% base reward + Co-op synergy bonuses (+10% to +25%)
        └── PlayerDataService.luau    -- Future Phase: DataStoreService (UserId keys), Nova Crystals, Mastery

StarterPlayer
└── StarterPlayerScripts
    └── NovaClient/
        ├── Bootstrap.client.luau     -- Client startup & service wiring
        ├── Controllers/
        │   ├── CameraController.luau     -- High-altitude 22° FOV camera dynamically fitted to ArenaBounds
        │   ├── InputController.luau      -- Keyboard/Gamepad + Mobile Relative Touch Drag (+Z offset)
        │   ├── ShipController.luau       -- Smooth 2D movement of ShipRoot inside ArenaBounds
        │   ├── ShipVisualController.luau -- Binds ShipVisual to ShipRoot, banking/tilt, thruster VFX
        │   ├── ProjectileRenderer.luau   -- BulkMoveTo bullet/orb loop, Graze detection, 35–45% ally dimming
        │   └── AudioController.luau      -- AudioPlayer/Wire SFX & music feedback
        └── UI/
            ├── HUDController.luau        -- Charge bar, Level 1–5 indicator, Chain/Graze meter, Boss/Event UI
            └── EvolutionPickerUI.luau    -- 2 big icon-first cards + 4s Stasis timer + 5s auto-pick countdown
```

---

## 3. Immediate Vertical Slice Milestones (`T1` – `T6`)

| Milestone | Status | Scope & Deliverable | Exit Criteria / Approval Gate |
| :--- | :---: | :--- | :--- |
| **T1 — MCP Diagnostic & Blueprint** | **DONE** | Audit Blender MCP (17 tools) & Roblox Studio MCP (41 tools); analyze technical risks and lock `NOVA Core` blueprint. | Read-only report approved by Game Designer. |
| **T2 — Workspace & Core Docs** | **CURRENT** | Create `D:\workflow\PROJECT_NOVA\` directory tree and author `GAME_DESIGN.md`, `ASSET_GUIDELINES.md`, and `DEVELOPMENT_ROADMAP.md`. | All folders and 3 Markdown specs verified on Drive `D:` and approved. |
| **T3 — Greybox `ShipController` + 2.5D Camera** | **NEXT** | Set `CharacterAutoLoads = false`; build `ArenaBounds`, `CameraController` (`22°` FOV aspect-fitted), `ShipRoot` + Greybox `Ship_Velocity` visual banking, treadmill starfield, and PC/Gamepad + Mobile Touch Drag (`+Z` offset) controls. | Playtest in Studio: responsive movement, smooth banking, strict arena clamping, zero console errors. |
| **T4 — Core Combat, Auto-Fire, Orbs & Graze** | **PLANNED** | Add `ObjectPool` + `BulkMoveTo` client auto-fire lasers, scrolling Greybox drone/asteroid waves, enemy bullets with outer **Graze Ring** + inner **Hitbox**, magnetic **Energy Orbs**, and **Level 1 → 5** Charge progression (+ Lv 4 2-card picker). | Playtest in Studio: 60 FPS pooled combat, accurate math collisions, satisfying orb magnet & level-ups. |
| **T5 — 30-Second Fun Check & Polish** | **PLANNED** | Tune ship speed, fire rate, graze sparks, screen shake/hit-flash, sound cues (`AudioPlayer`), and HUD readability until the Greybox loop feels genuinely addictive. | Game Designer playtests and signs off on core arcade feel. |
| **T6 — Blender `Ship_Velocity` Model & Visual Swap** | **PLANNED** | Model original `Ship_Velocity` (`< 4,000 tris`, `-Z` Forward, attachments) in Blender, backup `.blend` in `01_BLENDER/Source/Ships/`, export `.glb` to `02_EXPORTS/Ships/`, import via Open Cloud, and swap onto `ShipVisualController`. | Blender mesh replaces Greybox seamlessly with zero changes to `ShipController` or hitbox logic. |

---

## 4. Long-Term Expansion Phases (Post-`T6`)
- **Phase 2 — Full Class Roster & Deep Evolution:** Add `TITAN` and `PHANTOM` Blender models + class-specific Level 1–5 Evolution trees and Adaptive Evolution weighting.
- **Phase 3 — 1–4 Player Co-op & Boss Encounters:** Squad lobby/join flow, Rescue Pod 1.5s revives, 35–45% ally VFX dimming, Stage 3 Boss with telegraphed attack phases, and 5-minute `NOVA ALERT` Cosmic Anomaly events.
- **Phase 4 — Permanent Progression & Launch:** `DataStoreService` persistence, `Nova Crystal` unlocks, Daily Missions, Ship Mastery cosmetics, and multi-device QA.
