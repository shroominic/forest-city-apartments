# nomads.city 3D map

three.js map of the main island of Forest City (Johor, Malaysia). Soft clouds hide everything beyond it.

## Run

```bash
npm install
npm run dev        # http://localhost:5183
npm run build      # dist/
```

- The map shows five tags (Transportation Hub A, Longevity Clinic B4, ZuForestCity B, Coworking A1, Gym & Wellness on
  the lower half of the Marina Hotel). Hover or tap a building for its name and block. Tags are set in
  `scripts/build_scene.py`.
- Pitch and place popups: wording, facts and photo choices are in `src/pitch.js`.
- Photos: `npm run media` (`scripts/make_media.py`, `scripts/make_flightmap.mjs`). The source photos and videos are
  not in the repository; crops, blurs and clip times are in `scripts/make_media.py`. Check each new picture for
  faces, signs and number plates before you publish.
- WhatsApp invitation: update both direct links in `index.html`. The pitch and place popups reuse the bottom link.
- Rebuild the scene data: `npm run data`.
- Dev server only: `?lm=<id>` loads single landmark models (`src/landmarks/README.md`), `?look=plain` turns the
  visual style off, and `window.fc` gives the scene to the browser console. `?lang=en` or `?lang=zh` works everywhere.

## Live site (Cloudflare Worker `nomads-city`, https://nomads.city)

```bash
npm run deploy
```

Sign-up emails are in the D1 database `nomads-waitlist`. They are personal data: keep exports private.

```bash
npx wrangler d1 execute nomads-waitlist --remote --command "SELECT * FROM signups ORDER BY created_at DESC"
```

Delete one address on request:

```bash
npx wrangler d1 execute nomads-waitlist --remote --command "DELETE FROM signups WHERE email='name@example.com'"
```

Telegram alert: each new address is sent to one Telegram chat, with the total. To connect it (or to change the
bot or chat), run the script yourself; it asks for the bot token and stores both values as Worker secrets:

```bash
bash scripts/telegram_setup.sh
```

To stop the alerts: `npx wrangler secret delete TELEGRAM_BOT_TOKEN`.

## Labels

- Block letters: some come from OpenStreetMap addresses, most (mainly villas) are assigned by
  `scripts/build_scene.py`. "North Court" and the "Pavilion" names are made up.
- "Longevity Clinic" is the Google Maps place "Klinik 1 Hope Forest City", put on Starview Bay block B4.

## Layout

| Path | Content |
|---|---|
| `src/` | three.js app |
| `src/landmarks/` | hand-made models of the main buildings |
| `public/` | data and pictures the app loads |
| `worker/` | Cloudflare Worker: static files and the sign-up endpoint |
| `scripts/` | data and picture build |
| `data/`, `attempts/*/out/` | inputs of the data build (OpenStreetMap dump, building heights, terrain, photos) |

## Accuracy

- Footprints and roads are map data. Positions are good to a few metres where OpenStreetMap is current.
- Only the Carnelian Tower has a published height (180 m, developer figure). Other tower heights come from
  OpenStreetMap floor counts and research estimates. Low buildings use model heights or defaults.
- The island is a flat platform: no open elevation model includes it.
- The sea floor is not surveyed.
- Facades, trees and lamps are procedural.

## Sources and licences

- © OpenStreetMap contributors (ODbL)
- Overture Maps Foundation, Microsoft and Esri Community Maps building footprints
- Google Open Buildings v3 and Open Buildings 2.5D Temporal (CC BY 4.0)
- 3D-GloBFP, Che et al. 2024 (CC BY 4.0)
- Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under
  COPERNICUS by the European Union and ESA
- Contains modified Copernicus Sentinel data 2025-2026
- © ESA WorldCover 2021 (CC BY 4.0); canopy height: Meta and World Resources Institute (CC BY 4.0)
- Bathymetry: NOAA NCEI ETOPO 2022
- Photos from Wikimedia Commons: author and licence are shown with each photo

The full list of credits and data licences is in `CREDITS.md`.

## Not in the repository

Source photos and video for `public/media/`, large research files, sign-up data and secrets are not in the
repository. So `npm run media` does not run from a fresh clone; the finished pictures are in `public/media/`.
`npm install && npm run dev` runs the site, and `npm run data` rebuilds the map data. Publishing needs access to the
Cloudflare account: `npm run deploy`.
