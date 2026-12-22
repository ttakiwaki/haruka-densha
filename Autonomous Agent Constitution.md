# AGENTS.md — Yamanote Line WebGPU Simulator (Autonomous Build Rules)

You are building a **browser-based, 60–120 fps Japanese commuter train driving simulator** of the full **34.5 km, 30-station JR East Yamanote Line** (11-car E235-0 series) using **TypeScript + Vite + Three.js (`three/webgpu` + `RenderPipeline` + TSL) + Web Audio API**.

## 1. Hands-Off Autonomy & Self-Verification Protocol

- **Do not pause to ask the user for permission or minor design choices.** Make the most authentic, performance-safe engineering decision and log it in `RUNLOG.md`.
- **Never claim a phase is complete without automated proof.** Every milestone must pass:
  1. `npm run typecheck` (zero TypeScript errors)
  2. `npm run test` (deterministic headless physics/D-ATC/compiler unit tests)
  3. `npm run verify:e2e` (Playwright headless/headed browser run confirming zero console/page errors, verifying FPS & draw-call budgets, and saving screenshots to `artifacts/` for your own visual inspection).
- **Maintain handoff state:** After every milestone or before stopping, update `RUNLOG.md` (completed work, metrics, test outputs) and `RECOVERY.md` (exact next step and command) so Persistent Mode runs can resume cleanly with zero wasted tokens.
- **Inspect your own visuals:** Whenever you build or modify shaders, stations, lighting, or cab UI, capture Playwright screenshots (and short clips if needed), inspect them critically, and fix z-fighting, floating geometry, backwards Japanese text, or blown-out bloom before moving on.

## 2. Hard Performance Budgets (M2 Mac 60–120 FPS Target)

- **Renderer:** Strictly use `three/webgpu` (`WebGPURenderer` with automatic WebGL2 fallback), `RenderPipeline`, and **TSL** (Three.js Shading Language). **NEVER** use legacy `EffectComposer` or hand-hacked multi-pass WebGL post-processing.
- **Draw-Call Ceiling:** Keep active scene draw calls **under 150** at all times. Batch all repeating trackside geometry (sleepers, fasteners, catenary masts, viaduct piers, sound walls, platform screen doors, city blocks) using `InstancedMesh` or `BatchedMesh`.
- **Floating-Origin Rendering (Mandatory):** Rebase world chunk coordinates relative to the player train every 500 m so rendered geometry always stays near `(0, 0, 0)` and 32-bit GPU jitter never occurs.
- **Chunk Streaming:** Divide the 34.5 km loop into **70 chunks (~500 m each)** wrapping cleanly at Ōsaki (`0 m` ↔ `34,500 m`). Mount only **1.5 km ahead** and **300 m behind** the train. Dispose unmounted geometries/buffers cleanly to keep VRAM **under 500 MB**.
- **Zero Hot-Loop Allocations:** Never allocate `new THREE.Vector3()`, `Matrix4`, arrays, or strings inside `requestAnimationFrame` or the physics tick. Pre-allocate scratch objects.
- **Quality Presets:** Ship `Medium` (default for M2 60–120 fps) and `High` (full quarter-res volumetric shafts, SSR, horizon AO, extended draw distance) plus a live HUD perf readout (`FPS`, `Frame ms`, `Draw Calls`, `Triangles`, `VRAM`).

## 3. Anti-Blocky Visual & Atmosphere Standards

- **Pure TypeScript First:** Build all geometry procedurally in TypeScript. Do not block on external 3D modeling tools; keep a clean optional `.glb` loader hook for future hero swaps.
- **Kill the "Roblox" Look:**
  - Never leave large surfaces as flat untextured colors. Use real CC0 PBR textures (weathered concrete, ballast gravel, rusted steel, corrugated iron, asphalt) plus procedural grime/patina TSL shaders.
  - Give procedural Tokyo buildings architectural silhouettes: beveled edges, recessed window bays, instanced balconies, rooftop AC units/water tanks, vertical Japanese signs, and reflective/emissive night-window shaders.
  - Draw all Japanese signage (JR East green-stripe station boards, `JY` codes, speed boards, platform numbers, cab glass-cockpit dials) via high-DPI **Canvas2D** atlases so Kanji/Hiragana/Romaji are razor-sharp.
- **Dynamic Sky & Weather (No Snow):** Implement a real-time fast-adjustable **day-night cycle** (crisp day → golden hour sun shafts → deep atmospheric Japanese night sky with glowing Tokyo skyline) and **dynamic weather events** (clear ↔ passing rain showers with wet SSR platforms, rain streaks, and animated cab wipers).

## 4. Authentic Japan Audio Rules (100% Free — Zero Paid APIs)

- **Zero Paid APIs:** Never require paid cloud TTS or paid asset keys.
- **Mechanical & Track Audio (Web Audio API):**
  - Real-time **Mitsubishi SiC-VVVF** PWM synthesis mapped to motor frequency, speed, and traction/coast/regen-brake states.
  - Bogie-spaced rail-joint clacks (`ga-tan go-ton`), tight-curve flange squeal, air-brake release hiss, Mascon notch detents, D-ATC chimes, and **dual horns** (soft electronic horn + AW-5 air whistle).
  - Dynamic `ConvolverNode` acoustic reverb crossfading between open viaduct, sound-barrier wall, steel bridge, and cutting/tunnel.
- **Japanese-Only Intercom Voiceovers:**
  - Research and store exact **Japanese-only** JR East Yamanote Line onboard announcements (`次は〇〇…`, `まもなく〇〇…`, door side, real transfer lines) and platform PA lines in `data/announcements.json`.
  - Batch-generate static `.opus` audio files once via the free Python CLI **`edge-tts`** (`ja-JP-NanamiNeural` for onboard, `ja-JP-KeitaNeural` for platform PA). Process playback live in Web Audio through a cabin-speaker bandpass EQ + subtle reverb chain.
- **Late-2026 Departure Melodies (_Hassha_ Melodies):**
  - Synthesize accurate Web Audio FM/bell/piano note sequences (with platform reverb and `.ogg` drop-in override slots) using **JRE-IKST-010** for standard platforms (including Shinjuku and Akihabara—explicitly **ignore** the Yodobashi Camera promo) plus the **6 signature local melodies**:
    1. **Kanda (`JY02`)** — _Mondamin_
    2. **Komagome (`JY10`)** — _Sakura Sakura_
    3. **Ikebukuro (`JY13`)** — _Bic Camera_
    4. **Takadanobaba (`JY15`)** — _Astro Boy (Tetsuwan Atom)_
    5. **Ebisu (`JY21`)** — _The Third Man_
    6. **Takanawa Gateway (`JY26`)** — _Glorious Gateway_

## 5. Token-Efficiency & Code Hygiene

- Keep TypeScript modules focused and **under 400 lines per file**.
- Keep all route geometry, building footprints, and station metadata in `public/route/` JSON/binary files—never inline massive coordinate arrays inside `.ts` files.
- Keep `src/sim/` 100% decoupled from Three.js and DOM APIs so physics tests run instantaneously in Node.

## 6. Git

Never run git push (or modify git remotes). Leave all pushes to the user.
