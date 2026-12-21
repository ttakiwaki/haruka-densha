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
