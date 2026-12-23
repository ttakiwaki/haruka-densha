# Resume after Phase 8F + 8G

All Phase 8A–8G work is in the local working tree above `4951067` (no `git push` performed). Phase 8F verified all 30 Uchimawari inner-track platforms, fixed `hall()` inner-platform signboard/pier clipping at `JY05`, `JY13`, and `JY25`, and confirmed zero door-side mismatches across `uchimawari.json`, `data/announcements.json`, and rendered platforms. Phase 8G extracted real OSM surroundings (`data/yamanote-env.json.gz`, `204.6 KB`) from `.cache/Tokyo.osm.pbf`, excluded `337` misplaced filler buildings from parks/rivers/rail yards, and rendered greenery/trees, recessed green cutting embankments & retaining walls, reflective rivers/canals & bridge girders, elevated Shuto Expressway viaducts, rail yards with parallel dummy tracks, curved noise barriers, level crossing props, platform benches/vending/LED signs, and richer building variety—verified across 20 Golden Hour and Rainy Night PNGs in `artifacts/phase8fg/`.

```sh
git status --short
npx tsc --noEmit && npx vitest run && npm run build
```

## Verification status & exact next step

- `npx tsc --noEmit`: 0 errors. `npx vitest run`: `14/14` files, `61/61` tests passed (including byte-for-byte offline compiler rebuild and all-70-chunk `clearance.test.ts`). `npm run build`: passed (`index-HeKlTfbb.js 995.66 kB`, `282.05 kB` gzip).
- `npm run verify:e2e`: `22/23` passed (`6.8m`), `0` console/page/network errors, peak draw calls `96–138 < 150`, peak VRAM `144–259 MB < 500 MB`, warmed loop memory matched (`10,182,764` attribute bytes, `46` textures, `127` geometries).
- Only remaining failure: pre-existing Phase 8D phase-sensitive assertion `seen[1]` (`[491, 0, 142]`) in `tests/e2e/loop.e2e.ts`'s Medium full-loop test. Revisit that Keihin-Tōhoku encounter-phase assertion if desired. No `git push` performed.
