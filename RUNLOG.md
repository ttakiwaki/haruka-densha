# Phase 0 — Scaffold and verification harness

Completed 2026-12-21 UTC. Linked AGENTS.md and PLAN.md to the supplied Autonomous Agent Constitution and Master Architecture and Phase Roadmap files to preserve one source of truth.

Vite, strict TypeScript, Three.js r188, Vitest and Playwright are installed and locked. The test fixture uses instanced track components, a procedural TSL ballast material and a RenderPipeline scene pass. WebGPURenderer retains automatic WebGL2 fallback. The browser gate explicitly requires WebGPU.

The HUD samples frame intervals over at least 500 ms and reads full-frame draw and triangle counts. VRAM is Three.js info.memory.total in decimal MB, an estimate limited to renderer-tracked resources.

| Check | Result |
| --- | --- |
| npm run typecheck | Passed, zero errors |
| npm run test | 2 frame timing tests passed |
| npm run verify:e2e | 1 passed, zero console errors and zero uncaught page errors |
| npm run build | Passed with a Vite chunk size warning, 849.88 kB JS minified, 230.77 kB gzip |

Headless Chromium at 1280 × 720 reported WebGPU, 60 FPS, 16.67 ms, 10 draws, 10,045 triangles and 11.17 MB tracked GPU memory after warmup. This is a short fixture sample. Inspected artifacts/phase-0.png, corrected streaking on the ballast sides with 3D noise coordinates and inspected the regenerated screenshot.

## Phase 1 — OSM route compiler

Completed 2026-12-21 UTC. Overpass returned HTTP 406. Switched to BBBike's Tokyo OSM PBF (Last-Modified 2026-12-19) and cached a compact 2.7 MiB corridor snapshot including GSI elevation samples. No Overpass calls are needed to regenerate. See public/route/README.md for attribution, regeneration and schema.

- Both OSM relations connect by node identity. All 223 clockwise and 212 opposing rail ways are represented. Matched JY01–JY30 stop positions in both directions. Station references are provisional for later cab stop calibration.
- Projected OSM length 34,462.250 m. After periodic smoothing and uniform scale 1.001204109, the measured polyline is 34,499.953 m and integrated Catmull–Rom length is 34,500.007 m. Exact wrapped chainage is 34,500 m. Maximum turn 1.5515° at 4.929 m spacing. No nonfinite knots, spline reversals or discontinuous seams.
- Outer ways lacked ele and incline. Retained available tags and estimated grades from smoothed GSI terrain, peaking at 24.561‰ absolute. Do not treat these as measured rail gradients.
- Generated 70 chunks, 2,463 additional rail ways including opposing services, and 40,349 building features including 151 multipolygon relations. npm run compile:route -- --offline reproduced the dataset. Vitest also compared every file in an isolated offline rebuild.
- Typecheck passed. Vitest passed 8 tests including disconnected way, NaN, kink and wrap rejection. Production build passed with the existing large JS chunk warning. Playwright passed the Phase 0 fixture at 60 FPS, 10 calls, 11.17 MB and zero console/page errors. Inspected artifacts/phase-0.png. Route rendering begins in Phase 3.
