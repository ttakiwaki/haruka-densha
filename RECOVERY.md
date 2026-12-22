# Resume after Phase 7

Keep all uncommitted Phase 2–7 work above 4951067, including the compiled route, audio, textures, scenery worker, traffic, hero modules and tests. Start in the project root with port 5179 free. Use `npm ci` and `npx playwright install chromium` on a fresh checkout. Keep the Mac awake and run one GPU benchmark at a time.

```sh
git status --short
cat AGENTS.md PLAN.md RUNLOG.md public/route/README.md
npm run typecheck && npm run test && npm run verify:e2e && npm run build
```

Next planned step is Phase 8. Start with `npx vitest run tests/sim` and inspect `src/sim/slice.ts`, `src/sim/service.ts`, `src/world/lanes.ts` and `src/traffic/index.ts`. Generalize the short reverse preview to an entire counter-clockwise service, including profile direction, D-ATC blocks, platform sides, traffic and Japanese cues. Check the hero modules in the new travel direction. Their terminal branches currently target clockwise driving and the JY01–JY03 preview.

Run `npm run verify:e2e -- heroes.e2e` for both 10× capture drives and `npm run verify:e2e -- loop.e2e` for the uninterrupted Medium and High audits. Inspect `artifacts/phase-7-*.png`, `artifacts/phase-7-{golden,rain}.json` and `artifacts/phase-6-loop.json`. The comparison gallery is `artifacts/phase-7.html`. For projection or exclusion edits use `npm run compile:route -- --offline`. Keep the fixed landmark layer separate from streamed geometry. Hold → after leaving JY28 for the Tokyo Tower sightline. The DoCoMo and Tochō view is between JY19 and JY18.

## Manual driving update

Use manual B1–B7 or EB to brake at station markers. If OVERRUN appears, stop and press R to skip the missed station with penalty. Verify with `npx vitest run tests/sim/protection.test.ts` and `npm run verify:e2e -- manual.e2e`. The test-only driver in tests/sim/driver.ts supplies manual notches to previous route audits. See the latest RUNLOG.md entry for full verification status.
