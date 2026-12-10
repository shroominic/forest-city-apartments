# Forest City Apartment Explorer

Explore the apartment towers and villas on Forest City Island 1 in Johor, Malaysia. This is a standalone fork of the [Nomads City 3D map](https://github.com/zucity/nomads-city).

[Open the live apartment explorer](https://forest-city-apartments.shroominic.workers.dev/)

## Explore

Select a building on the island, or search for a development and block in the directory. Drag to orbit, use the wheel or pinch to zoom, and use the right mouse button or two fingers to pan.

Click a tower to zoom to its exterior. Click a window or balcony to highlight the apartment on the real façade. Its card shows the level, stack, modeled footprint and available published details. **View closer** moves the camera toward that apartment. Close the detail card with **×** to return to the previous position and zoom.

For a cutaway, select a level under **Floor view**. The lower floors, podium and island stay in view. Select **Building exterior** to restore the façade, or **Island directory** to return to the island overview.

## What the model shows

The explorer covers 64 towers and 234 villas. Its 23,002 selectable homes are model instances. The highest modeled apartment level is 40 in Starview Bay and Nigella Park. A total of 287 buildings have a mapped floor count, and 11 use an estimate.

- Each building links to the OpenStreetMap footprint and identifies its floor-count source. The explorer prefers a mapped count when it conflicts with the inherited scene. Other counts are estimates. The island scene keeps its original building heights.
- A 2017 developer brochure gives typical floor plans for matched blocks. The explorer uses the published unit count for those blocks and displays the series name, bedroom description, and published size range. The brochure links in the building panel open the reference. A typical plan can differ from the rooms on a particular level.
- The model assumes apartments start on level 3 in towers. All 27 Ataraxia towers use the printed stack numbers and positions from the brochure. The model fits the markers into each mapped footprint and estimates the boundaries between them. The other 37 towers use a modeled circulation strip and numbered cells. The displayed area is the horizontal area of the modeled polygon and can include common space. A villa is one selectable home across its full height.
- Three footprints tagged commercial in the map have an apartment plan in the brochure. Their building panels explain the discrepancy. Buildings without evidence of housing, including Carnelian Tower, can be identified on the island. They have no assigned apartment inventory.

## Run locally

Use Node.js 22.12 or later and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:5183. The production build uses the checked-in scene, apartment data and map assets.

```sh
npm test
npm run build
npm run preview
```

To test camera return in desktop and touch layouts, run the browser checks from the repository root. The test runner starts and stops its local web server.

```sh
npx playwright install chromium
npm run test:e2e
```

To rebuild the apartment footprints from the archived OpenStreetMap data and published plan counts, run the following from the repository root.

```sh
uv run --python 3.12 --with shapely==2.2.0 scripts/build_apartment_plans.py
```

The generator writes `src/apartments/footprints.json`. The [block records](src/apartments/published-plates.json) link to the source brochure. To reproduce the numbered stack positions, download that PDF and run `uv run scripts/register_apartment_stacks.py /path/to/brochure.pdf` before the footprint generator. The [registration script](scripts/register_apartment_stacks.py) documents the orientation, fit and checks for each block. See [map credits and data licences](CREDITS.md).

## Deploy

With Wrangler installed and authenticated to the target Cloudflare account, run `npm run deploy`. The configuration publishes static assets to the separate `forest-city-apartments` Worker on `workers.dev`.
