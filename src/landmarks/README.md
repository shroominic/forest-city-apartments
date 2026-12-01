# Landmark models

A landmark model is one file that replaces the plain extrusion of one or more buildings with hand-made geometry.
The published models are the files in this folder that `index.js` lists in `LOADERS`.

## Contract

```js
export const match = (b) => b.label === '...';   // which scene.json buildings the model owns
export function build({ buildings, data, part, scenery, groundAt, random, geom2d, clearTrees, instances }) { ... }
export const facadeGLSL = `...`;                 // optional, see "Facades"
// need three.js? import it yourself: import * as THREE from 'three';
```

`build` runs once, after `scene.json` has loaded.

| Argument | Meaning |
|---|---|
| `buildings` | The records that `match` selected. `r` = rings, flat `[east, north, ...]` (first = outline), `h` = height in metres, `blk` = block letter. |
| `data` | All of `public/data/scene.json`. |
| `part(b)` | Drawing surface for building `b`. Everything you draw with it is hovered, highlighted and clicked as `b`. Give every record its own body: a record with no geometry falls back to the plain block. |
| `scenery` | The same drawing surface for details that must not be clickable (pools, decks, ground canopies, planters). |
| `groundAt(e, n)` | Ground height at a point. Start walls about 1 m below it. |
| `random(b)` | Seeded random generator for a record, so the model is the same on every load. |
| `geom2d` | Plan helpers: `ring`, `area`, `centroid`, `scale`, `offset`, `resample`. See `kit.js`. |
| `clearTrees(ring)` | Hides the generic trees inside a ring `[[e, n], ...]`, so you can plant your own. |
| `instances(geometry, items, o)` | Draws many copies of one vertex-coloured geometry in one draw call. `items`: `{ e, n, y, scale, rot, tint }`. `o`: `{ castShadow, doubleSide, flat, rough }`. |

A drawing surface has `wall`, `loft`, `cap`, `slab`, `tri` and `add` (see `kit.js`). `add()` takes any three.js
geometry in world space: x = east, y = up, z = -north.

Local frame: origin 1.336 N, 103.593 E; 110574 m per degree of latitude, 111289.7 m per degree of longitude.

## Facades

The `facade` option of `wall` and `loft`:

- `plain`: your colour, with your `rough` and `metal`.
- A shader facade that draws windows by itself and stays calm at a distance: `ribbon` (white band and ribbon
  windows), `curtain` (dark blue glass with light floor lines), `windows` (grid of windows), `tower` (residential
  tower with planted balconies).
- `custom`: your own window shader. Export `facadeGLSL`, GLSL that runs per fragment inside the building material.
  In scope: `vFUv` (x = metres along the wall, y = metres above its base), `vMeta.x` (your `seed` option), `bh`
  (wall height), `uNight`, `fcHash(vec2)`, `fcNoise(vec2)`. Set `diffuseColor.rgb`, `fcWin` (0..1 glass amount,
  which makes it glossy) and optionally `fcLit`. Anti-alias with `fwidth` and fade fine patterns to their average at
  a distance, or they shimmer. There is room for one custom facade in the scene, and `towers-a.js` uses it.

## Rules

- Plain JavaScript geometry only: no image textures, downloaded files, new packages or network requests.
- Keep the triangle count low: the page runs on phones.
- Stay on the real footprint (a few metres outside at most) and keep the top within about 10 % of `b.h`
  (map markers sit just above the roof).
- The page has a bright daytime look. Colours are linear RGB and read lighter than you may expect because the
  scene exposure is low: white render is about `[0.8, 0.8, 0.78]`, dark glass about `[0.02, 0.06, 0.11]` with
  `rough` 0.1, metal 0.2.
- Thin details (rails, mullions) under about 0.4 m shimmer from far away. Prefer slabs, fins and recesses with depth.
- No signs, logos or lettering.

## Add or change a model

1. A new model can start as `drafts/<id>.js` in this folder. `drafts/` is not in the repository and not in builds.
   Imports from there need one more `../`.
2. Run `npm run dev` and open `http://localhost:5183/?lm=<id>`. On the dev server, `?lm=<id>[,<id>...]` loads only
   the models you name, so one unfinished file cannot break another. The browser console shows model errors, and
   `window.fc.landmarks` gives each model's size and triangle count.
3. To publish it, move the file to `src/landmarks/<id>.js` and add it to `LOADERS` in `index.js`.
