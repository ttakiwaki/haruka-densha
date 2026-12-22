# Yamanote route data

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), via [BBBike Tokyo](https://download.bbbike.org/osm/bbbike/Tokyo/). This derivative database and the compressed source snapshot are available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Display attribution when rendering this data.

Elevation source — 国土地理院「[標高タイル](https://maps.gsi.go.jp/development/ichiran.html)」を加工して作成. Processed Geospatial Information Authority of Japan DEM, zoom 12. These values estimate terrain. No surveyed rail elevation or incline tags were present on the outer loop. Bridges, tunnels, elevated stations and cuttings may differ substantially from this approximation.

## Regeneration

From the project root after npm ci, run `npm run compile:route -- --offline`. The included data/yamanote-osm.json.gz contains corridor features, source node IDs, both route relations and terrain samples. The default command uses it first. If absent, it reads .cache/Tokyo.osm.pbf or downloads the Tokyo extract, then uses cached GSI text tiles or downloads missing tiles. No Overpass queries are required. Use `npm run compile:route -- --refresh` for a new OSM extract, retaining cached terrain tiles. Downloads require curl. Run `npm test` after an update.

## Coordinate and streaming contract

- stations.json contains the clockwise relation 1972920, opposing relation 1972960, transform and ordered stations. Coordinates ll and innerLL are [longitude, latitude] in WGS84. The node fields identify OSM train stop positions. Field s is a provisional stop reference in metres along the clockwise line. Actual 11-car cab stop boards still need calibration.
- Project to east and north metres using scripts/geo.mjs. Subtract origin and multiply by scale. World x points east, y up and z south. World zero is the smoothed Ōsaki stop. The uniform scale converts the smoothed 3D route to 34,500 m. rawLength is the unscaled projected OSM polyline length.
- Each of 70 chunks owns [start, end) with a shared end knot. Each has 100 intervals of 34,500 / 7,000 m. Use uniform Catmull–Rom interpolation on track positions with before and after as ghost knots. Their s values wrap. Rebase world coordinates around the player before conversion to float32. Grade is positive uphill in per mille. Horizontal and terrain Gaussian smoothing use 10 m and 230 m standard deviations respectively.
- structures retains outer way IDs, tags and global chainage spans. A span may appear in more than one chunk. rails contains [x,z] polylines for other railway=rail ways in the corridor, including crossings and sidings. Fragments share endpoints and inner marks the opposing line. Elevation and structural tags are preserved where present. OSM layer is relative stacking order.
- buildings contains closed outer and inner [x,z] rings with original tags. IDs use w for ways and r for multipolygons. Each building intersecting the 300 m corridor is assigned once and kept whole, so some vertices extend past the boundary. The buffer is measured against the compiled horizontal centerline.

## Physics profile

profile.json is regenerated alongside the chunks. Its grade (‰ uphill) and curvature (absolute inverse radius in m⁻¹) arrays share the 7,000 uniform clockwise knots, excluding the repeated endpoint. Curvature uses a three-point circle spanning eight intervals. The simulation derives advisory speeds from geometry. These are estimates for gameplay, not published speed restrictions.

## Phase 3 preview

Open `/?slice=tokyo` to run Tokyo → Kanda → Akihabara. This short service subtracts train travel from Tokyo's clockwise reference, reverses the grade sign and samples the same centreline. The second track is a procedural parallel offset. Station positions, left platforms, overhead structures and the 11-car sight boards are approximate.

`platforms.json` contains the current modular station assignments and readings. Inner platform numbers follow the [Tokyo Station map](https://www.tokyostationcity.com/information/pdf/stationyard_1fb1.pdf) and [JR East Yamanote table](https://www.jreast.co.jp/equipment/equipment_1/wheelchair/pdf/yamanote.pdf). `stations.json` also lists `spanningBuildings` to skip where simplified building envelopes could obstruct the rails. The compiler checks against the complete loop before chunking. All source footprints remain available.

## Phase 6 driving and traffic

Open `/` for the clockwise timetable. Click the map or use the station menu. The 59 minutes run from departure to return and the listed times are minutes and seconds since departure. The cycle multiplier controls the sky and shower schedule independently of train speed. To load a run directly, use `/?start=JY24` or for example `/?start=JY26&hour=17.5&cycle=60&weather=dynamic`. Jumping rotates the timetable while retaining the original chainage for scenery, track resistance, D-ATC lookahead, flange audio and traffic. The Tokyo → Akihabara reverse preview remains available at `/?slice=tokyo`.

All 30 modular platforms use the readings, styles and side flags in `platforms.json`. Side flags follow the Japanese PA data. The outer platform override for JY26 fills the missing OSM field. Models, board positions and platform geometry remain approximations. Chunk construction runs in a module worker. Only the active window, its lane data and instance buffers are needed on the main thread.

The rolling stock follows procedural parallel axes. The opposing track widens from 4.4 m to 10.5 m at right-hand platforms. The compiler uses the preserved OSM rail names to locate corridor boundaries and adds `portals` on the affected chunks. Keihin-Tōhoku occupies chunks 36–68 and the simplified Shinkansen corridor occupies 36–69. The latter treats the northern and southern approaches as one continuous visual service. The fleet uses estimated speeds and headways, with independent local stops and a passing express. There is no shared-track dispatch with the player's train. Building exclusions cover all outer rings within a conservative 25 m clearance allowance around the loop.

Run `npm run verify:e2e -- loop.e2e` to check the launcher, the full P5 drive with D-ATC and all three train families. The loop audit compares GPU counters after warming the same five chunks at both ends. It saves per-stop samples in `artifacts/phase-6-loop.json` and cab captures in `artifacts/phase-6-*.png`. These counters estimate renderer-tracked allocations.

## Phase 7 stations and skyline

Hold **←** or **→** to look out of a cab side window. Release to face forward. Click the scene first if a range input or select has keyboard focus. On a clockwise `/?start=JY28&hour=17.43` run, look right about 200 m after departure for Tokyo Tower. Its bearing here is over 90° from the track tangent. Buildings, the elevated railway and passing trains can block it along the rest of the leg. Start from `/?start=JY19&hour=21&weather=rain` for the forward view of Tochō and DoCoMo just before Yoyogi.

The worker builds the JY01, JY03, JY17 and JY26 overrides in the existing station batches. The Gateway roof uses shared triangular folds with simulated diffuse transmission. Additional terminal tracks are scenic. The modeled Shinkansen platforms follow the simulator's parallel express lane.

`data/landmarks.json` lists longitude first, latitude second. The offline compiler projects the sites through the same transform as the route and records world metres in `stations.json`. Elevation follows the nearest estimated ground. The forest edge follows the track and the two Gateway anchors are fitted within the combined OSM precinct. The Nishi-Shinjuku offices are an approximate backdrop. The six requested tower coordinates and heights are fixed. Architectural details, sign copy and clock hands are illustrative.

`spanningBuildings` also excludes generic envelopes at the new sites and station complexes. `roofLimits` caps selected city extrusions along sightlines with no changes to source rings. The fixed skyline uses nine merged geometries plus a single instanced forest. It follows the 500 m origin independently of the track streamer. Visibility ends at 6 km, with a separate TSL haze curve on the towers.

Run `npm run verify:e2e -- heroes.e2e` to regenerate `artifacts/phase-7-{golden,rain}.json` and the corresponding PNGs. Each run measures the drive through the destination stop with the normal display clock and accelerated simulation. Screenshot holds pause the train and are excluded from timing. The uninterrupted Medium and High loop benchmarks remain in `loop.e2e.ts`.
