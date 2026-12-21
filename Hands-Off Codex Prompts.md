# PROMPTS.md — Copy-Paste Prompts for GPT-6.3 Astra (Codex)

Drop `AGENTS.md`, `PLAN.md`, and this file into a new empty folder, open **Codex CLI** (or **Codex Desktop App** with `GPT-6.3 Astra`), and choose either **Option A (Ultra Hands-Off)** or **Option B (Phase-by-Phase)**.

---

## Option A: Ultra Hands-Off Autonomous Kickoff (Recommended for "See What It Can Do")

Use **Codex Desktop App → GPT-6.3 Astra → Persistent Mode (`∞`)** (or `/goal` in Codex CLI). Run in two big autonomous waves so you don't hit context degradation:

### Wave 1 — Build the Playable, Stunning 3-Station Golden Slice (Phases 0–5)
```text
Read AGENTS.md and PLAN.md completely. Execute Phases 0 through 5 autonomously without stopping to ask me questions.

Goal: Deliver a playable, visually stunning, 60-120 fps 3-station vertical slice (Tokyo -> Kanda -> Akihabara) of the Yamanote Line WebGPU simulator with:
1. Real compiled OpenStreetMap Yamanote tracks, parallel corridors, and Tokyo building footprints (all 70 chunks compiled, first 3 stations mounted for the slice).
2. Decoupled E235-0 physics, D-ATC, 3D E235 cab with live Canvas2D glass cockpit, and Keyboard/Gamepad/Mouse controls.
3. Full Three.js WebGPU + TSL RenderPipeline, CC0 PBR textures, anti-blocky Japanese building facades, fast day-night cycle (Day -> Golden Hour -> Night), and dynamic rain showers with SSR and animated wipers.
4. Full authentic Japan audio: Web Audio Mitsubishi SiC-VVVF, rail clacks, curve squeal, dual horns, late-2026 departure melodies (JRE-IKST-010 + 6 local melodies, skipping Yodobashi Camera), and Japanese-only edge-tts intercom announcements with cabin-PA EQ/reverb.

Enforce every performance budget in AGENTS.md (<150 draw calls, floating-origin rebasing, <500 MB VRAM). After each phase, run typecheck, unit tests, and Playwright visual/FPS verification, inspect your own screenshots in artifacts/, fix any visual or console bugs, and update RUNLOG.md and RECOVERY.md before advancing.
```

### Wave 2 — Unlock the Full 30-Station Loop, Hero Landmarks & Reverse Loop (Phases 6–8)
```text
Read AGENTS.md, PLAN.md, RUNLOG.md, and RECOVERY.md. Execute Phases 6 through 8 autonomously.

Goal:
1. Mount all 70 compiled chunks for the full 34.5 km, 30-station Sotomawari loop with the Flexible Timetable Launcher (default 59-min Ōsaki -> Ōsaki loop + jump-in at any station JY01-JY30 + cycle/weather controls).
2. Add instanced opposing Yamanote E235, parallel Keihin-Tōhoku E233, and Shinkansen AI traffic.
3. Run an automated Playwright autopilot across the entire 34.5 km loop to catch and fix any broken splines, clipping piers, floating buildings, or VRAM leaks.
4. Execute Hero Station visual upgrade passes for Tokyo, Akihabara, Shinjuku, and Takanawa Gateway, verifying each via Playwright screenshots at Golden Hour and Rainy Night.
5. Unlock Uchimawari (counter-clockwise) driving across all 30 stations and run final M2 60-120 fps optimization.

Update RUNLOG.md and RECOVERY.md after every milestone.
```

---

## Option B: Phase-by-Phase Prompts (Maximum ChatGPT Plus Quota Control)

Run each prompt in Codex CLI at the recommended effort level.

### Phase 0 — Scaffold & Verification Harness (`medium` effort)
```text
Read AGENTS.md and PLAN.md. Execute Phase 0: scaffold Vite + TypeScript + three/webgpu + Vitest + Playwright. Create a minimal WebGPU test scene with a live FPS/draw-call/VRAM perf HUD, plus RUNLOG.md and RECOVERY.md. Verify with typecheck, Vitest, and a Playwright test confirming 0 console errors.
```

### Phase 1 — OSM Route Compiler (`medium` effort)
```text
Read AGENTS.md, PLAN.md, and RUNLOG.md. Execute Phase 1: build scripts/compile-route.mjs to fetch real Yamanote Line tracks, parallel rail corridors, elevation/structure tags, JY01-JY30 station nodes, and Tokyo building footprints (within 300 m) from OpenStreetMap, compiling them into public/route/chunks/chunk_00.json..chunk_69.json and stations.json. Include an offline fallback/cache so re-runs don't hammer Overpass. Verify closed 34.5 km loop integrity and zero NaN/kinked splines with automated tests.
```

### Phase 2 — E235 Physics, D-ATC & Input (`medium` effort)
```text
Read AGENTS.md, PLAN.md, and RUNLOG.md. Execute Phase 2: build the pure-TS src/sim/ module (11-car E235-0 tractive/braking curves, Mascon P1-P5/N/B1-B7/EB, brake lag, gradient/curve resistance, D-ATC speed envelopes & auto-braking, 59-min timetable, cm stop/time/comfort scoring) and src/input/ (Keyboard + Gamepad + Mouse). Verify all physics curves and an automated <50 cm station stop via Vitest.
```

### Phase 3 — 3-Station Golden Slice (`high` effort)
```text
Read AGENTS.md, PLAN.md, and RUNLOG.md. Execute Phase 3: build the floating-origin chunk streamer, instanced track/ballast/catenary/viaduct generator, 4 modular Japanese station archetypes (with Canvas2D JR East signage), and the 3D E235 cab with live Canvas2D glass-cockpit dials. Mount Tokyo -> Kanda -> Akihabara. Verify via Playwright that a scripted drive hits >=60 fps and <150 draw calls with clean screenshots.
```

### Phase 4 — WebGPU TSL Shaders, Sky & Weather (`high` effort or Persistent Mode `∞`)
```text
Read AGENTS.md, PLAN.md, and RUNLOG.md. Execute Phase 4: add scripts/fetch-cc0-textures.mjs for CC0 PBR textures, upgrade the renderer to the full TSL RenderPipeline (horizon AO, volumetric sun shafts, wet SSR, bloom, TRAA, ACESFilmicToneMapping), build the procedural Japanese building facade shader, and implement the fast day-night cycle + dynamic rain showers (wet platforms, rain streaks, animated wipers). Capture and inspect Playwright screenshots for Golden Hour, Night, and Rainy Night; fix any visual artifacts.
```

### Phase 5 — Authentic Japan Audio Suite (`medium` effort)
```text
Read AGENTS.md, PLAN.md, and RUNLOG.md. Execute Phase 5: build src/audio/ with Web Audio Mitsubishi SiC-VVVF synthesis, bogie rail clacks, curve squeal, dynamic viaduct/bridge/tunnel reverb, dual horns (electronic + AW-5), and late-2026 Yamanote departure melodies (JRE-IKST-010 + 6 local melodies, skipping Yodobashi Camera). Research exact Japanese-only JR East announcements for all 30 stations into data/announcements.json and write scripts/generate-voices.py using free edge-tts (ja-JP-NanamiNeural + ja-JP-KeitaNeural) -> .opus with live cabin-PA EQ/reverb. Verify with automated tests.
```

### Phase 6 — Full 30-Station Loop & AI Traffic (`high` effort or Persistent Mode `∞`)
```text
Read AGENTS.md, PLAN.md, and RUNLOG.md. Execute Phase 6: connect all 70 compiled chunks for the full 34.5 km Sotomawari loop, add the Flexible Timetable Launcher (default 59-min Ōsaki -> Ōsaki loop + jump-in at any station + cycle/weather controls), and spawn instanced opposing Yamanote, parallel Keihin-Tōhoku, and Shinkansen AI trains. Run a full-loop Playwright autopilot audit and fix any geometry, spline, or VRAM leaks.
```

### Phase 7 — Hero Station Landmarks (`high` effort or Persistent Mode `∞`)
```text
Read AGENTS.md, PLAN.md, and RUNLOG.md. Execute Phase 7: build custom procedural hero overrides for Tokyo (multi-track canopy & Shinkansen corridor), Akihabara (overhead Chūō-Sōbu bridge & neon district), Shinjuku (massive platform complex & skyline), and Takanawa Gateway (origami timber/membrane roof). Verify each via Playwright drive-through screenshots at Golden Hour and Rainy Night while staying >=60 fps and <150 draw calls.
```

### Phase 8 — Uchimawari Reverse Loop & Final Tuning (`medium` effort)
```text
Read AGENTS.md, PLAN.md, and RUNLOG.md. Execute Phase 8: unlock Uchimawari (counter-clockwise) driving across all 30 stations with reversed D-ATC blocks, stop markers, platform sides, and announcements. Run final M2 60-120 fps profiling and update RUNLOG.md with final benchmarks.
```