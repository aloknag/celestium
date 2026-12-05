# Asset ledger: immersive landing (`?gl=1`)

Every file the GPU landing loads, where it came from, under what terms, and what was done to it. The scripts
in `celestium-spa/scripts/assets/` execute this ledger (`sources.mjs` holds the URLs, `sources.lock.json` the
SHA-256 of every master), so change one and change the other. Nothing is fetched at runtime from a third
party: the app serves its own copies from `public/tex/` and `public/data/`.

Masters live in `celestium-spa/assets-src/` (gitignored, never committed). Only the compressed outputs below
are committed: **1.0 MB in total** (limit 5 MB).

| Output (committed) | Bytes | Source | Licence / terms | Credit (shown in the app: Menu, Credits) |
| :-- | --: | :-- | :-- | :-- |
| `public/tex/2k/earthDay.*.webp` (2048x1024, sRGB, q90) | 339,984 | NASA Blue Marble Next Generation with topography and bathymetry, August 2004, 5400x2700 | NASA media: not copyrighted; credit requested | NASA Earth Observatory, Blue Marble Next Generation |
| `public/tex/2k/earthLights.*.webp` (2048x1024, grey, q80) | 33,516 | NASA Black Marble 2016, 3 km composite (Suomi NPP VIIRS) | NASA media: not copyrighted; credit requested | NASA Earth Observatory image by Joshua Stevens, using Suomi NPP VIIRS data from Miguel Román, NASA GSFC |
| `public/tex/2k/clouds.*.webp` (2048x1024, grey, q80) | 101,474 | **Ours: procedural placeholder (see flags)** | ours | none needed |
| `public/tex/2k/moon.*.webp` (1024x512, grey, q80) | 135,950 | NASA Moon Trek WMTS, LRO WAC global mosaic (303 ppd), zoom 3 tiles | NASA media: not copyrighted; credit requested | NASA/GSFC/Arizona State University (LRO WAC) |
| `public/tex/2k/milkyWay.*.webp` (2048x1024, sRGB, q94) | 38,722 | ESO eso0932a, "The Milky Way panorama", `cdn.eso.org/images/large/eso0932a.jpg` | **CC BY 4.0** | **"ESO/S. Brunier"** (mandatory attribution) |
| `public/data/stars.*.bin` (9,096 stars) | 72,772 | Yale Bright Star Catalogue, 5th rev. (Hoffleit and Warren), HEASARC table `bsc5p` | HEASARC is a US Government service; no restriction asserted on the catalogue | Yale Bright Star Catalogue via NASA HEASARC |
| `public/data/faint.*.bin` (36,000 stars) | 288,004 | **Ours: procedural decoration (see flags)** | ours | none needed |
| `public/tex/manifest.json` | 1,234 | ours | ours | none |

Source URLs (all fetched 2026-11-27; hashes in `sources.lock.json`):

- Earth day: `https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/august/world.topo.bathy.200408.3x5400x2700.jpg`
- Earth lights: `https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg`
- Moon: `https://trek.nasa.gov/tiles/Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02/1.0.0//default/default028mm/3/{row}/{col}.jpg` (16 x 8 tiles of 256 px)
- Milky Way: `https://cdn.eso.org/images/large/eso0932a.jpg`
- Stars: `https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync?REQUEST=doQuery&LANG=ADQL&QUERY=SELECT hr, ra, dec, vmag, bv_color FROM bsc5p` (VOTable, binary)

**Every row above is credited in the app** (Menu, then Credits, with the GPU landing only), in the wording of the last
column; `celestium-spa/src/gl/credits.ts` holds it and `src/gl/credits.test.ts` fails when `public/tex/manifest.json`
ships an asset with no entry there. The ESO line links to the CC BY 4.0 licence; the clouds and the faintest stars are
said to be procedural. Each credited work also says in a few words what was changed (CC BY 4.0 asks that changes are
indicated; the NASA works are shown no less honestly): the short form of the table below, in `credits.ts`, which the
test insists on.

## Credit lines against their source pages (checked 2026-12-05)

| Asset | Source page | What it asks | Our line |
| :-- | :-- | :-- | :-- |
| Earth day | `science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/` | "please credit NASA Earth Observatory" (made by Reto Stöckli) | matches |
| Earth lights | files: `science.nasa.gov/earth/earth-observatory/earth-at-night/maps/` (no line there); release article: `.../night-light-maps-open-up-new-applications-90008/` | article: "NASA Earth Observatory images by Joshua Stevens, using Suomi NPP VIIRS data from Miguel Román, NASA GSFC" | **changed** to that wording |
| Moon | LROC terms: `lroc.im-ldi.com/about/terms`; Moon Trek layer metadata: `trek.nasa.gov/moon/TrekWS/rest/cat/metadata/fgdc/html?label=LRO_WAC_Mosaic_Global_303ppd_v02` | "NASA/GSFC/Arizona State University"; Trek: use constraints "None", credit "The LROC Team" | matches |
| Stars | `heasarc.gsfc.nasa.gov/W3Browse/star-catalog/bsc5p.html`, `.../docs/heasarc/acknow.html` | cites Hoffleit and Warren (1991); the HEASARC sentence is asked of research publications only | matches |
| All NASA | `www.nasa.gov/nasa-brand-center/images-and-media/`, `science.nasa.gov/earth/faq/` | not copyrighted in the US; acknowledge NASA; imply no endorsement | matches |

Pages not reached: the old Earth Observatory image use policy (`earthobservatory.nasa.gov/image-use-policy`) now
redirects to the Observatory's front page, so the Earth Science FAQ stands in for it; `svs.gsfc.nasa.gov` (flag 4)
supplies nothing that ships. The ESO line is not NASA's and was not re-checked.

For the owner, if Celestium ever becomes commercial: LROC's own site asks for permission for commercial use of images
that did not come from the LROC PDS archive. The mosaic here came from NASA's Moon Trek, whose metadata states no use
constraints; re-fetching it from the PDS archive (public domain) would settle it either way.

## What was done to each file

| Asset | Transformation (`scripts/assets/maps.mjs`, `stars.mjs`, `faint.mjs`) |
| :-- | :-- |
| Earth day | Lanczos3 downscale to 2048x1024, WebP q90 (4k tier: 4096x2048, untracked). Bake-off in `docs/perf/m0-results.md`. |
| Earth lights | Greyscale, black level clipped at 56 (removes the satellite noise floor), a baked glow around the brightest cities, 2048x1024, WebP q80. |
| Clouds | Generated, not photographed (`clouds.mjs`): domain-warped fractal noise sampled on the sphere (no seam, no polar pinch), shaped by a latitude profile of the real circulation, 2048x1024 grey WebP q80. Deterministic for a given seed. |
| Moon | 128 tiles stitched to 4096x2048, greyscale, Lanczos3 to 1024x512 for Lite and Standard (2048x1024 for Cinematic, untracked), WebP q80. |
| Milky Way | Equirectangular in galactic coordinates, 2048x1024. A median(5) and a 0.6 px blur remove the photographic stars (the stars come from the two star layers, so they are not doubled), and a galactic-latitude mask `smoothstep(26, 12, abs(b))` removes everything that is not the band (no smudges). WebP q94. |
| Stars | 9,096 stars with V magnitude and B-V from `bsc5p`, packed to 8 bytes each (int16 direction x3, uint8 magnitude, uint8 colour) behind a 4-byte count. J2000 equatorial; the renderer rotates them to the ecliptic of date. |
| Faint stars | 36,000 seeded points, magnitude 7 to 10, density weighted by the luminance of the Milky Way map so they cluster where the real sky does. Same 8-byte format. |

## Flags (read before shipping)

1. **Clouds are a procedural placeholder.** No equirectangular cloud composite was reachable: NASA's cloud
   fraction feature image is a Mollweide projection with coastlines drawn on it, which cannot be used as a
   texture. The pattern is ours and does not show the real weather. M1 should swap in a real NASA cloud map if
   one is found; the manifest and shader do not change.
2. **Faint stars are "decorative, not catalogued".** They are not real stars; the manifest marks them
   `decorative: true`. They only fill the sky between the 9,096 real ones. They must never be labelled or used to
   point at anything.
3. **ESO Milky Way is credited in the app** (Menu, Credits): "ESO/S. Brunier", CC BY 4.0, with a link to the licence
   and a note of the changes ("stars removed, band isolated, resized and recompressed for the web").
   That condition for making `?gl=1` the default is met.
4. **NASA SVS was unreachable.** The Deep Star Maps 2020 and CGI Moon Kit files under
   `https://svs.gsfc.nasa.gov/vis/a000000/...` answered HTTP 403 from the build machine (curl and Edge), so they
   were probed and not used. The four probed URLs are in `sources.mjs` (`SVS_PROBES`); if they ever answer, the
   files land in `assets-src/svs/` for a manual swap.
5. **NASA `dynamicimage/` URLs return 1280 px renditions.** Use the `content/dam/` URLs (the originals), as the
   scripts do.
6. **Gaia was not used.** No Gaia data is in the repo or the build.
7. **The KTX2/Basis transcoder is tooling only.** `basis_transcoder.js/.wasm` (Apache-2.0, from `three@0.170.0`'s
   examples, SHA-256 cross-checked against the npm package) is used by `npm run assets:bakeoff` to measure KTX2
   decode time and error. It is not bundled, not served and not a runtime dependency (the bake-off outcome is in
   `docs/perf/m0-results.md`).
8. **No third-party request at runtime.** Fonts, textures and data come from the app's own origin.
9. **Adapted code.** The planet magnitude formulas in `celestium-spa/src/lib/skyPlanets.ts` are adapted from
   `astronomy-engine` (MIT License, Copyright (c) 2019-2023 Don Cross); the library itself is already a dependency.

## Regenerating

```
cd celestium-spa
npm run assets:fetch      # masters into assets-src/ (verifies sources.lock.json)
npm run assets:build      # public/tex/2k/*, public/tex/manifest.json, public/data/*.bin (and the untracked 4k tier)
npm run assets:bakeoff    # WebP vs KTX2 (ETC1S, UASTC): bytes, decode, VRAM, error on a crop
```
