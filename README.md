# Forest City rentals

Select a tower on Forest City Island 1, then click an apartment on its exterior. Choose **View inside** to see a 3D cutaway of a published typical apartment. Point to a room, or tap it, to see its name. The island stays visible. Close the interior to return to the same camera position, or choose **Join rental waitlist** for that home. Visitors can also select an apartment with the keyboard.

[Open the rental map](https://forest-city-apartments.shroominic.workers.dev/) · [View inside Regalia Park F 902](https://forest-city-apartments.shroominic.workers.dev/?home=regalia-park-f-902&view=inside)

## Coverage and source limits

The map includes 64 apartment towers and 234 villas. Each tower has a typical floor plan matched to a named block. The maps in Country Garden Pacificview’s October 2017 brochure show 747 numbered stacks. Those positions are aligned to OpenStreetMap building footprints. The boundaries between stacks are estimated.

Regalia Park F has stack 01 in the northwest, 02 in the northeast, 03 in the southeast and 04 in the southwest. The site uses the user-confirmed address **Apartment 902** for the northeast apartment on level 9. Elsewhere the label gives the modeled level and typical stack. A door number requires evidence for that particular home.

Most towers use level 3 as the first modeled residential level. Of the 298 included buildings, 287 have a mapped floor count and 11 use a model estimate. The island retains its original building heights. Nigella Park B has two documented standard floor ranges. Levels 4–28 have a four-bedroom example and levels 29–36 have a three-bedroom example, both about 422 m². The site offers units in this block only on those floors. A villa is one whole home. Three towers have a commercial map tag and a published residential plan, so their residential levels are uncertain.

The 3D rooms follow the developer’s illustrated apartment layouts. The model preserves the traced door openings. Kitchens, balconies and furniture use the published example where available. The developer shows several variants and mirrored units. The model fits a representative layout into the selected apartment and orients it toward its exterior. The source linked on the rental card identifies the design. Individual walls, door numbering and furnishings require a floor-specific handover drawing or other as-built record. No complete public door schedule was found. Malaysia’s survey department describes the floor plans and strata schedule included in a certified survey. [JUPEM certified strata plans](https://www.jupem.gov.my/ms/carian/papar/post/757)

The waitlist records interest in a selected home. Rental availability and prices require a listing from the owner.

## Run locally

Use Node.js 22.13 or later and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:5183. Vite development and preview save waitlist requests in the git-ignored file `private/rental-waitlist.sqlite`. Run the tests and build from the repository root.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

## Map performance

The island draws when the camera, selection or scene changes. A stationary map can stay on screen without drawing more frames. The mobile profile uses smaller terrain and foliage files, a lower pixel budget and a single building mesh for the overview. Close views draw visible building groups. Apartment records load by development. Interior geometry and its floor plan load when a visitor chooses **View inside**. Devices without WebGL 2 open a 2D island map with apartment selection and the same rental waitlist.

After changing the source island data, regenerate the ground textures and mobile models. The texture generator uses the Chromium installed for the browser tests.

```sh
node scripts/bake-ground.mjs
node scripts/build-map-lod.mjs
```

## Reproduce the apartment data

The [block records](src/apartments/published-plates.json) give the brochure URL. Download that PDF, then run the four registration scripts against it. Each script checks the source edition. The registration scripts document how the printed stack numbers were read and fitted to each tower. The footprint generator checks the marker counts, containment and overlaps.

```sh
uv run scripts/register_apartment_stacks.py /path/to/brochure.pdf
uv run scripts/register_regalia_stacks.py /path/to/brochure.pdf
uv run scripts/register_starview_stacks.py /path/to/brochure.pdf
uv run scripts/register_coastal_stacks.py /path/to/brochure.pdf
uv run --python 3.12 --with shapely==2.2.0 scripts/build_apartment_plans.py
node scripts/build_rental_inventory.mjs
```

## Deployment and waitlist access

This fork deploys to the `forest-city-apartments` Cloudflare Worker. The production waitlist uses the `RENTAL_DB` D1 binding. An authenticated administrator can inspect `rental_waitlist` in the Cloudflare D1 console. The public endpoint accepts an email and a unit ID. Repeated requests for the same email and home create one entry.

```sh
wrangler d1 execute RENTAL_DB --remote --file worker/rental-schema.sql
npm run deploy
```

This project is a fork of the [Nomads City 3D map](https://github.com/zucity/nomads-city). See [credits and licences](CREDITS.md).
