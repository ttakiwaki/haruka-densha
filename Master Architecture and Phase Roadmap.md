# PLAN.md — Yamanote Line WebGPU Simulator (Master Build Plan)

## 1. Project Overview
* **Target:** Full **34.5 km, 30-station JR East Yamanote Line** (59-minute Ōsaki → Ōsaki loop, matching *JR East Train Simulator* pacing) driving an **11-car E235-0 series** train.
* **Rollout:** **Sotomawari (clockwise)** drivable across all 30 stations first, with live opposing Uchimawari, parallel Keihin-Tōhoku, and Shinkansen AI traffic; **Uchimawari driving** unlocked in Phase 8.
* **Controls:** Unified input layer for **Keyboard + Gamepad + Mouse** (clickable/draggable 3D Mascon & UI).
* **Launcher:** Default to the full 59-minute Ōsaki → Ōsaki loop, with jump-in at any station (`JY01`–`JY30`), time-of-day + cycle speed multiplier (`1x`–`60x`), and weather mode (`Clear`, `Rain`, `Dynamic Showers`).

---

## 2. Target Repository Structure
```text
yamanote-webgpu/
├── AGENTS.md                   # Permanent agent rules & perf budgets
├── PLAN.md                     # This master build plan
├── RUNLOG.md                   # Auto-maintained milestone & metric log
├── RECOVERY.md                 # Auto-maintained resume checkpoint
├── scripts/
│   ├── compile-route.mjs       # OSM Overpass -> 70 streamable chunks + stations.json
│   ├── generate-voices.py      # edge-tts -> Japanese-only .opus cabin & platform PA
│   └── fetch-cc0-textures.mjs  # Downloads/packs free CC0 PBR textures (Poly Haven/AmbientCG)
├── data/
│   ├── stations-meta.json      # JY01-JY30 metadata, platform sides, archetypes, melodies
│   └── announcements.json      # Researched Japanese-only JR East PA scripts
├── public/
│   ├── route/
│   │   ├── stations.json       # Compiled station positions & stop markers
│   │   └── chunks/             # chunk_00.json .. chunk_69.json (500 m each)
│   ├── audio/
│   │   ├── voices/             # Generated .opus Japanese PA clips
│   │   └── overrides/          # Optional user .ogg drop-in slots
│   └── textures/               # Compressed CC0 PBR textures
├── src/
│   ├── sim/                    # Pure TS (Node-testable): E235 physics, D-ATC, timetable, scoring
│   ├── audio/                  # Web Audio: SiC-VVVF, track acoustics, dual horns, melodies, PA EQ
│   ├── world/                  # Floating-origin streamer, spline track, 4 station archetypes, heroes
│   ├── shaders/                # TSL WebGPU RenderPipeline, dynamic sky, weather, facade shaders
│   ├── cab/                    # 3D E235 cockpit, animated wipers/Mascon, Canvas2D glass cockpit
│   ├── traffic/                # Instanced opposing Yamanote, Keihin-Tōhoku, Shinkansen AI
│   ├── input/                  # Unified Keyboard + Gamepad + Mouse Mascon controller
│   └── ui/                     # Launcher, HUD, perf monitor, station result overlay
└── tests/
    ├── sim/                    # Vitest deterministic physics & D-ATC tests
    └── e2e/                    # Playwright visual, autopilot, and FPS/draw-call tests
```

---

## 3. Core Technical Specifications

### A. E235-0 Physics & D-ATC (`src/sim/`)
* **Mascon Notches:** `P1`–`P5` (Power), `N` (Coast), `B1`–`B7` (Service Brake), `EB` (Emergency).
* **Dynamics:** 11-car mass (~330 t tare + passenger load), constant-torque into constant-power tractive curve (max accel ~3.0 km/h/s, service decel up to ~4.2 km/h/s, EB ~5.0 km/h/s), realistic brake-cylinder build/release lag, jerk limiting, Davis aerodynamic drag, permille (`‰`) gradient resistance, and curve resistance.
* **D-ATC:** Continuous distance-to-target braking curve against ahead AI train blocks, curve speed limits, and station stopping points (max service speed 90 km/h). Triggers authentic D-ATC chime on speed-step drops and automatic service braking if exceeded.
* **Scoring:** Stop accuracy in `cm` (target `±50 cm` of 11-car stop board), timetable adherence (`±1 s`), and passenger comfort (penalizes high jerk `da/dt` near 0 km/h).

### B. WebGPU + TSL Visual Pipeline (`src/shaders/`)
* `WebGPURenderer` + `RenderPipeline` with MRT (`color`, `normal`, `depth`, `roughness`).
* **Dynamic Tokyo Sky & Cycle:** Sun/moon elevation, Rayleigh/Mie atmospheric scattering, warm golden-hour sun shafts, star/city-glow night sky, and aerial perspective fog tied to the 1.2 km draw distance.
* **Weather System:** Smoothly interpolates `rainIntensity` (`0.0` → `1.0`): darkens asphalt/concrete roughness for wet SSR reflections, spawns screen/windshield rain streaks, activates animated 3D cab wipers, and deepens ambient reverb.
* **Procedural Japanese Facade Shader:** Renders extruded OSM building footprints with beveled edges, lit/unlit window grids at dusk/night, subtle grime gradients, and instanced rooftop AC/balcony details.

---

## 4. Autonomous Phase 0–8 Roadmap

| Phase | Name | Effort | Primary Objective | Automated Exit Gate |
| :--- | :--- | :--- | :--- | :--- |
| **0** | **Scaffold & Verification Harness** | `medium` | Init Vite + TS + `three/webgpu` + Vitest + Playwright + `RUNLOG.md` + perf HUD. | `tsc`, Vitest, and Playwright blank WebGPU scene pass with 0 console errors. |
| **1** | **OSM Route Compiler & Data** | `medium` | Compile real 34.5 km Yamanote tracks, parallel tracks, gradients, `JY01`–`JY30` stations, and Tokyo building footprints into 70 chunks. | Validator confirms closed 34.5 km loop, 30 valid stations, no NaN/kinked splines. |
| **2** | **E235 Physics, D-ATC & Input** | `medium` | Pure TS `src/sim/` engine, 59-min timetable, scoring, and unified Keyboard/Gamepad/Mouse input. | Vitest proves 0–80 km/h times, D-ATC intervention, and `<50 cm` autopilot stop. |
| **3** | **3-Station Golden Slice (`Tokyo → Kanda → Akihabara`)** | `high` | Floating-origin streamer, track/catenary instancing, 3D E235 cab + glass cockpit, and 4 modular station archetypes. | Playwright drives Tokyo → Akihabara at `>=60 fps`, `<150` draw calls, clean screenshots. |
| **4** | **WebGPU TSL Shaders, Sky & Weather** | `high` / `∞` | Full TSL `RenderPipeline`, CC0 PBR textures, procedural Japanese facades, fast day-night cycle, and dynamic rain/SSR/wipers. | Playwright captures Golden Hour, Night, and Rainy Night screenshots; visual QA passes with zero z-fighting. |
| **5** | **Authentic Japan Audio Suite** | `medium` | Web Audio SiC-VVVF, track/reverb acoustics, dual horns, late-2026 departure melodies, and `edge-tts` Japanese-only PA pack. | Audio unit tests + Playwright verify zero audio context errors and all 30 station PA/melody triggers. |
| **6** | **Full 30-Station Loop & AI Traffic** | `high` / `∞` | Mount all 70 chunks, spawn opposing Yamanote + parallel Keihin-Tōhoku + Shinkansen AI trains, add Timetable Launcher. | Headless Playwright autopilot completes the full 34.5 km loop checking for spline/collision/VRAM leaks. |
| **7** | **Hero Station Landmark Passes** | `high` / `∞` | Upgrade **Tokyo, Akihabara, Shinjuku, and Takanawa Gateway** with bespoke procedural landmarks (overhead bridges, origami roof, neon districts). | Playwright drive-through captures for all 4 hero stations verified at `>=60 fps`. |
| **8** | **Uchimawari Reverse Loop & Polish** | `medium` | Unlock counter-clockwise (`Uchimawari`) driving across all 30 stations, reverse D-ATC blocks/stop markers, and final performance tuning. | Playwright verifies Uchimawari spawn/drive + full loop perf stays `60–120 fps` on M2. |