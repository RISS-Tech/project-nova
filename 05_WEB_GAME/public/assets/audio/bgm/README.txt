PROJECT NOVA — BGM Soundtrack Directory
=======================================

Place your 4 looped MP3 soundtrack files in this folder
(D:\workflow\PROJECT_NOVA\05_WEB_GAME\public\assets\audio\bgm\)
using these exact filenames:

1. bgm_title.mp3
   - Scene: Title Screen
   - Mood: Upbeat, heroic sci-fi space opening theme

2. bgm_hangar.mp3
   - Scene: Hangar Bay (Assembly & Ship Prep)
   - Mood: Chill, atmospheric ambient sci-fi lounge/tech groove

3. bgm_stage1.mp3
   - Scene: Stage 1 Horizontal Gameplay (Orbital Perimeter)
   - Mood: Energetic, mysterious sci-fi space combat theme

4. bgm_boss.mp3
   - Scene: Stage 1 Boss Fight (triggered after Boss Warning Siren)
   - Mood: High-intensity, urgent, adrenaline-pumping boss theme

Notes:
- AudioManager loads tracks lazily with smooth 1.2s crossfades on scene change.
- If any .mp3 file is not yet placed here, the game gracefully skips that track
  without throwing errors while all procedural Web Audio FX continue working.
