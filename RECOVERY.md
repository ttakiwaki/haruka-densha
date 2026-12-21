# Resume after Phase 1

Phase 1 passed. Review the data contract and recheck from the repository root.

```sh
cat AGENTS.md PLAN.md RUNLOG.md public/route/README.md
npm run compile:route -- --offline
npm run typecheck && npm test && npm run verify:e2e
```

On a fresh checkout install dependencies with `npm ci` and `npx playwright install chromium`. Keep data/yamanote-osm.json.gz with the project. Normal recompilation needs no downloads. The Playwright fixture uses WebGPU on localhost port 5179. It does not yet stream the route.

## Next step — Phase 2

Run `mkdir -p src/sim src/input tests/sim`. Start with deterministic Vitest cases for E235 acceleration, braking, D-ATC intervention and accurate automatic stopping, then implement the pure TypeScript fixed-step engine. Use clockwise s in metres from JY24 with modulo 34500 and grade in per mille. The GSI terrain grades are estimates. Station s values locate OSM stops and still require cab marker calibration.
