# M0 results: "Feel the Spin" spike behind `/?gl=1`

Branch `feat/immersive-webgl`, cut from `main` at a7899e9. Everything here was measured on one Windows 11
laptop (4 cores, Intel Iris Xe, Edge via `playwright-core`, `channel: 'msedge'`). It is directional: no real
phone was available, and `docs/perf/m0-phone-test.md` is what turns the go/no-go from "open" into a verdict.

## 1. Go / no-go (PRD section 15, the M0 gate, and the section 14 budgets)

| Criterion | Target | Measured | Verdict |
| :-- | :-- | :-- | :-- |
| Median fps at the Standard tier on a real mid-range phone | at least 45 | **Not measurable here.** Proxy: production build, 390x844 at 2x, Standard, 4x CPU throttle: median frame 16.7 ms (a 60 fps median), mean 42.1 fps, p95 33.4 ms, resolution scale 0.85. At 6x: 16.5 fps, and the watchdog hands the page back to Canvas 2D by design. | **Open**: needs the owner's phone (`m0-phone-test.md`). The proxy passes the median and misses the p95 budget |
| Ignition complete | at most 4 s (intro at most 3 s) | Intro 2.8 s, after textures are decoded and uploaded: 0.76 to 0.97 s on localhost (390x844, 1x), 3.8 to 4.7 s at 4x CPU throttle. Sequence on localhost: about 0.8 s + 0.4 s dip + 2.8 s = 4.0 s. On mid-range 4G the 1.2 MB first view adds 1 to 2 s | **At risk**: M1 should start the ignition once the Earth and stars are in (not all five maps) and trim the intro to about 2.4 s |
| Committed fps probe with results | yes | `scripts/perf/fps-probe.mjs`, table in section 3, raw `docs/perf/m0-probe.json` | Done |
| Licence ledger | yes | `docs/ASSETS.md` (sources, licences, credits, transformations, flags) | Done; ESO credit and a real cloud map are M1 items |
| 60 s capture for the owner | yes | `docs/capture/video/desktop-1280x800.mp4` (78 s) and `phone-390x844.mp4` (67 s), gitignored | Done |
| Initial-route JS | at most +5 kB gzip | main chunk 175.59 to 178.74 kB (**+3.15**), CSS 6.04 to 6.61 kB (**+0.57**): **+3.72 kB** | Pass |
| Lazy 3D chunk | at most about 200 kB (three) / 60 kB (OGL) | **24.24 kB gzip** (65.7 kB raw), raw WebGL2, no library | Pass |
| First-view textures | at most 2.5 MB | about 1.2 MB: Earth 332 kB, lights 33, clouds 99, Moon 133, Milky Way 38, stars 73, faint stars 288, chunk 24 | Pass |
| Full texture set | at most 12 MB | 1.0 MB committed (2k); the 4k tier is 1.9 MB and gitignored | Pass |
| Texture VRAM | at most about 100 MiB | about 30 MiB by arithmetic from the bake-off table (day 10.7, Milky Way 10.7, lights 2.7, clouds 2.7, Moon 0.7, plus render targets); not read from a GPU counter | Pass (estimate) |
| p50 at least 55 fps, p95 at most 25 ms at the default tier | yes | 1280x800 and phone viewports at 1x: 60 fps median, p95 16.8 ms. 1920x1080 at 2x (a 4K-class canvas on an iGPU), Standard: p50 16.9 ms but p95 49.8 ms (GPU-bound, resolution scale 0.95) | Pass except a 4K-class canvas on an integrated GPU |
| 30 fps floor with automatic degrade | yes | Resolution scale falls to 0.5 and the 5 s / 20 fps watchdog hands over to Canvas 2D (seen at 6x throttle) | Pass |
| Fallback chain, reduced motion, default route unchanged | yes | section 6 | Pass |

**Recommendation: go to M1 for the GPU landing behind `?gl=1`, conditional on the owner's phone test and on two M1
items found here (ignition timing, main-thread cost).** If the phone test shows less than 45 fps median at Standard
after the CPU pass, ship **"Enhanced 2D"** instead: the cached star layer, baked glow sprites, textured Moon and a
soft Milky Way band, all of which use the assets and look-dev from M0 and none of the renderer.

## 2. What M0 found that the brief did not know

1. **Stand pumped.** Stand is Earth-fixed, and the Earth's axis is tilted 23 degrees to the ecliptic, so the ring's apparent
   tilt swings 10 to 56 degrees through the day. A framing that followed the camera zoomed the Earth in and out
   (17 to 26 % of the width). Now the Earth has one size in every pose (154.3 px of radius at 1280x800 for all 24 hours,
   Float and Stand alike) and the ring wobble is masked: the hairline fades within 12 px of the screen edge and near the
   overlay text, labels hide, the Sun's glow dims.
2. **The camera sees a different Moon from the one in the sentence.** The camera sits on the Sun's side of the Earth, so the Moon
   it sees is nearly full whatever the phase from Earth; earthshine only shows from a night-side camera (the earthshine
   crop is Stand at the user's midnight). M1 adds an Earth-view phase glyph to the Moon label.
3. **The fallback proof found a real bug.** After a context loss the restored context starts without
   `EXT_color_buffer_float`, so the HDR target was incomplete and the page threw. Fixed (`reenableExtensions`) and
   the proof now passes.
4. **The dev server is not a fair probe.** Under CPU throttle React's development runtime was a quarter of the main thread
   (`jsxDEV`), so the probe runs against `vite preview` of a production build. Same code: 4x throttle went from
   19 to 23 fps (dev) to 36 to 45 fps (production).
5. **Float versus Stand** (section 5): the numbers differ more than the look does.
6. **Clouds are a procedural placeholder** and the Milky Way is behind the Earth on 72 % of days, not all of them
   (Sep 22 misses, and 50 % on a 390 px phone); both are in the ledger and the plan.

## 3. Frame-rate probe

`scripts/perf/fps-probe.mjs`: three viewports, three tiers, three CPU throttles, 8 s after a 2.5 s warm-up, production
build served by `vite preview`, 27 configurations. Caveats that matter: headless Edge on an Intel Iris Xe is not a phone;
CPU throttling slows JavaScript (and the browser's own main-thread work), not the GPU; the Cinematic rows used the 4k
textures that exist only on this machine (the 4k tier is gitignored, so a clean checkout falls back to 2k for Cinematic).
"Median fps" is 1000 / p50 (the PRD's median), "mean fps" is frames over time. A row marked "fell back" tripped the
watchdog (below 20 fps for 5 s) and the page returned to Canvas 2D, as designed.

| viewport | tier | CPU slowdown | mean fps | median frame ms (p50) | median fps | p95 ms | max ms | JS ms per frame (p50) | render scale | canvas px | ready ms | outcome |
| :-- | :-- | --: | --: | --: | --: | --: | --: | --: | --: | :-- | --: | :-- |
| 1280x800@1x | lite | 1x | 60.1 | 16.7 | 60 | 16.8 | 17.3 | 1.6 | 1 | 1280x800 | 3015 | ok |
| 1280x800@1x | lite | 4x | 36.4 | 33.2 | 30 | 50 | 99.9 | 12.4 | 0.5 | 640x400 | 5299 | ok |
| 1280x800@1x | lite | 6x | 14.3 | 66.6 | 15 | 116.4 | 116.6 | 30.5 | 0.5 | 640x400 | 11307 | fell back to Canvas 2D (watchdog) |
| 1280x800@1x | standard | 1x | 60.1 | 16.6 | 60 | 16.8 | 17.4 | 1.5 | 1 | 1280x800 | 855 | ok |
| 1280x800@1x | standard | 4x | 37.1 | 33.2 | 30 | 49.9 | 66.7 | 13 | 0.5 | 640x400 | 5533 | ok |
| 1280x800@1x | standard | 6x | 14.6 | 66.6 | 15 | 99.9 | 116.6 | 29.6 | 0.5 | 640x400 | 11248 | fell back to Canvas 2D (watchdog) |
| 1280x800@1x | cinematic | 1x | 60.1 | 16.7 | 60 | 16.8 | 17.1 | 1.6 | 1 | 1280x800 | 1148 | ok |
| 1280x800@1x | cinematic | 4x | 36.1 | 33.2 | 30 | 49.9 | 50.1 | 13.7 | 0.5 | 640x400 | 6367 | ok |
| 1280x800@1x | cinematic | 6x | 13.5 | 66.7 | 15 | 102.5 | 116.5 | 31.65 | 0.5 | 640x400 | 13325 | fell back to Canvas 2D (watchdog) |
| 1920x1080@2x | lite | 1x | 60.1 | 16.7 | 60 | 16.8 | 16.9 | 2 | 1 | 1920x1080 | 1058 | ok |
| 1920x1080@2x | lite | 4x | 32.4 | 33.3 | 30 | 50 | 66.7 | 14.8 | 0.5 | 960x540 | 6452 | ok |
| 1920x1080@2x | lite | 6x | 13 | 83.1 | 12 | 116.5 | 133.2 | 33.75 | 0.5 | 960x540 | 13906 | fell back to Canvas 2D (watchdog) |
| 1920x1080@2x | standard | 1x | 38.8 | 16.9 | 59 | 49.8 | 66.8 | 3 | 0.95 | 2736x1539 | 1294 | ok |
| 1920x1080@2x | standard | 4x | 29.7 | 33.3 | 30 | 66.6 | 83.4 | 16.6 | 0.5 | 1440x810 | 6214 | ok |
| 1920x1080@2x | standard | 6x | 11 | 99.8 | 10 | 133.1 | 149.7 | 40 | 0.5 | 1440x810 | 13471 | fell back to Canvas 2D (watchdog) |
| 1920x1080@2x | cinematic | 1x | 32.8 | 33.2 | 30 | 50.2 | 133.5 | 3.2 | 0.5 | 1920x1080 | 1591 | ok |
| 1920x1080@2x | cinematic | 4x | 24.9 | 33.4 | 30 | 66.6 | 83.3 | 19.2 | 0.5 | 1920x1080 | 7250 | ok |
| 1920x1080@2x | cinematic | 6x | 11.1 | 91.6 | 11 | 133.2 | 149.9 | 39.1 | 0.6 | 2304x1296 | 14530 | fell back to Canvas 2D (watchdog) |
| 390x844@2x | lite | 1x | 60.1 | 16.7 | 60 | 16.8 | 16.9 | 1.3 | 1 | 390x844 | 860 | ok |
| 390x844@2x | lite | 4x | 44.9 | 16.7 | 60 | 33.4 | 50.1 | 10.6 | 0.85 | 332x717 | 3965 | ok |
| 390x844@2x | lite | 6x | 16.2 | 66.5 | 15 | 90 | 100 | 26 | 0.5 | 195x422 | 10600 | fell back to Canvas 2D (watchdog) |
| 390x844@2x | standard | 1x | 60.1 | 16.7 | 60 | 16.8 | 16.9 | 1.4 | 1 | 585x1266 | 760 | ok |
| 390x844@2x | standard | 4x | 42.1 | 16.7 | 60 | 33.4 | 50 | 11.9 | 0.85 | 497x1076 | 3832 | ok |
| 390x844@2x | standard | 6x | 16.5 | 66.5 | 15 | 100 | 116.5 | 26.4 | 0.5 | 293x633 | 10498 | fell back to Canvas 2D (watchdog) |
| 390x844@2x | cinematic | 1x | 60.1 | 16.6 | 60 | 16.8 | 16.9 | 1.5 | 1 | 780x1688 | 971 | ok |
| 390x844@2x | cinematic | 4x | 41.6 | 16.7 | 60 | 33.4 | 50 | 11.6 | 0.85 | 663x1435 | 4728 | ok |
| 390x844@2x | cinematic | 6x | 14.6 | 66.6 | 15 | 100.8 | 116.6 | 32.15 | 0.5 | 390x844 | 12448 | fell back to Canvas 2D (watchdog) |

Reading it: at 1x everything holds 60 fps except the 4K-class canvas (1920x1080 at 2x), which is GPU-bound on an integrated
GPU and answers with the resolution scale (0.95 Standard, 0.5 Cinematic). At 4x the phone-sized viewport keeps a 60 fps
median with a long tail (p95 33 to 50 ms); the laptop-sized ones run a 30 fps median (25 to 37 mean). At 6x nothing survives and the
watchdog does its job. JavaScript per frame is 1.3 to 3.2 ms at 1x and 10.6 to 19.2 ms at 4x: the first M1 optimisation is the
main thread (DOM label writes, the per-segment hairline mask, the 8 Hz React snapshot), not the GPU.

## 4. Composition (Float, default pose) and the overlap check

Measured by `scripts/capture/overlap.mjs` from the geometry the renderer publishes, against the real DOM:

| viewport | ring span | Earth | notes |
| :-- | --: | --: | :-- |
| 1280x800 | 79.5 % (1018 px) | 24.1 % of the width (309 px) | the readout block (168 px) and a two-line sentence leave 560 px of ring height; width gives |
| 1366x768 | 73.9 % | 22.4 % | height-limited the same way |
| 1920x1080 | 85.5 % | 25.6 % | |
| 768x1024 | 83.9 % | 26.0 % | |
| 390x844 | 131 % (cropped) | 50 % | Moon ring semi-axis 81 % of the half width (limit 90 %) |
| 320x568 | 127 % (cropped) | 48.5 % | Moon ring 79 % of the half width |
| 844x390 (landscape phone) | 55.8 % | 164 px = 42 % of the height | right of the readout |

**Overlap check: 7 viewports x (4 Float seasons + 7 Stand hours + 2 Dial) = 91 frames, 0 hard overlaps**, judged on what is
drawn: ring and Moon ring segments with visible alpha inside a DOM text rectangle or within 3 px of the screen edge, drawn
label boxes over text or within 12 px of the edge, the Earth over text or within 12 px of the edge, the model of the overlay
against the DOM (0 drift), console errors (0). The Sun's glow reaches text in 8 Stand-noon frames; the renderer dims it
(lowest keep 0.40 on a 320 px phone, 0.65 to 0.93 on 768 px and wider). In Stand the mask fades up to 105 of 360 ring segments on 1280x800
and 185 on 320x568.

Milky Way behind the Earth (the heading is chosen once per layout; share of 365 days with the view axis within a band of
the galactic plane): 1280x800 59 % within 8 degrees, **72 % within 12**, 95 % within 20; 1366x768 73 %; 1920x1080 74 %; 768x1024 92 %;
844x390 82 %; 390x844 50 %; 320x568 25 %. Seasonal band latitude on 1280x800: Mar 20 -0.4, Jun 21 13.1, Sep 22 -22.3 (a miss),
Dec 21 9.6 degrees. Faint stars visible in the hero window at DPR 2 (`faint-count.mjs`): 1,234 on Sep 22 and 2,057 on Jun 21
(1280x800), 102 on a 390 px phone.

## 5. Float versus Stand (24 hours at the same instants; evidence, the owner decides)

Contact sheets: `docs/capture/sheets/float-24h.png` and `stand-24h.png` (24 hourly frames each, same viewport, same Earth size).

| | Float | Stand |
| :-- | :-- | :-- |
| Hours the "you" pin is on the visible hemisphere | **12 of 24** (the Earth turns it out of view) | **24 of 24** |
| Pin-to-Sun distance on screen (min / median / max) | 490 / 555 / 631 px | 54 / 498 / 548 px (the Sun comes to the pin at noon) |
| Mean per-pixel change between hourly frames (0 to 255) | 3.6 | 11.8 |
| Earth radius over the day | 154.3 px, constant | 154.3 px, constant |
| What moves | the Earth turns, the sky holds still | the Earth holds still, the Sun, Moon and stars sweep and the ring rolls |

Reading: Stand is the better clock (your city is always in view and the Sun walks up to it), Float is the calmer poster and the
only one where you see the planet itself turn. Stand is the busier picture (three times the per-pixel motion) and its ring tips
and rolls through the day, which the mask hides but does not remove. Hypothesis from the brief, partly held: Stand reads better as
a clock; Float feels more alive was **not** borne out by motion energy (Stand moves more), so "alive" here means the spin you can
recognise, which only Float shows. D1 (Float default, Stand one tap away) stands; the five-person test script is in
`m0-phone-test.md`.

## 6. Proofs

- **Default route unchanged** (`scripts/capture/regression.mjs`): `main` and this branch served side by side, driven with a fake
  clock at six viewports (1280x800, 1920x1080, 768x1024, 390x844, 320x568, 844x390 at 2x). Same DOM text, same number of canvases,
  no GPU canvas, no frame chips, no texture or star request, no console error; and no 4x4-box-filtered pixel differs from `main`
  by more than 3 levels of 255 (a filter is needed because the fake clock is not repeatable to the last pixel: `main` against
  itself differs by a few edge pixels). All 87 pre-existing tests are among the 363 that pass.
- **Fallback** (`scripts/capture/fallback.mjs`): with `getContext('webgl2')` forced to `null`, and after the GPU context is lost
  twice, the page ends on the Canvas 2D landing (not blank, clock and sentence present, no GPU canvas, no chips), 10 of 10 checks,
  no console errors. Software renderers are refused at creation (`failIfMajorPerformanceCaveat`). Stills in `docs/capture/fallback/`.
- **Reduced motion** (`scripts/capture/interact.mjs`): no sway (elevation identical 1.5 s apart), no ignition (title card never
  shows), scrub still works (SIMULATED appears), no console errors. Still: `docs/capture/t6/reduced-motion.png`.
- **Interaction**, 24 checks with real pointer events: ignition on a first visit only and skippable by any input; scrub moves the
  clock, shows SIMULATED and eases back in about 1.7 s; tilt reaches the Dial and the chip follows; the Dial-to-Stand orbit is one
  eased swing of 1.12 s (largest step 28 degrees in 100 ms); chips; a double tap resets; YEAR holds the Earth's spin.
- **Evidence sheets** (`scripts/capture/sheets.mjs`, `docs/capture/sheets/`): `scrub-8frames.png`, `orbit-dial-to-stand.png`,
  `intro-8frames.png`, `float-24h.png`, `stand-24h.png`.

## 7. Texture bake-off (Gate 1 amendment A2)

WebP first; KTX2 (ETC1S, UASTC with zstd) only if it won its tier. Error is PSNR on a crop of the map; VRAM is the size on the
GPU after mip generation. Raw rows: `assets-src/bakeoff/results.json` (gitignored; `npm run assets:bakeoff` rebuilds it).

| Map and tier | Codec | Bytes on the wire | PSNR on the crop | VRAM | Encode |
| :-- | :-- | --: | --: | --: | --: |
| Earth day 2k | WebP q80 | 180 kB | 33.1 dB | 10.7 MiB | 0.6 s |
| | **WebP q90 (shipped)** | **340 kB** | **35.5 dB** | 10.7 MiB | 0.6 s |
| | WebP q95 | 522 kB | 36.9 dB | 10.7 MiB | 0.8 s |
| | ETC1S | 267 kB | 28.2 dB | 1.3 MiB | 12 s |
| | UASTC + zstd | 1,873 kB | 39.8 dB | 2.7 MiB | 97 s |
| Earth day 4k | WebP q90 | 1,017 kB | 38.7 dB | 42.7 MiB | 3.2 s |
| | ETC1S | 945 kB | 30.6 dB | 5.3 MiB | 42 s |
| | UASTC + zstd | 6,919 kB | 41.0 dB | 10.7 MiB | 396 s |
| Moon 2k | WebP q80 | 561 kB | 38.7 dB | 2.7 MiB | 1 s |
| | UASTC + zstd | 2,350 kB | 47.4 dB | 2.7 MiB | 96 s |

Verdict: WebP is 4 to 10 times smaller on the wire than UASTC at comparable error and decodes with `createImageBitmap` off the main
thread; ETC1S is 48 % larger than WebP q80 and 5 dB worse. KTX2 only buys VRAM (4k Earth 42.7 MiB RGBA8 against 10.7 MiB UASTC),
which does not matter at 2k and costs a 256 kB transcoder. **T5 (the transcoder) was dropped.** Not measured: KTX2 transcode and
upload time (the transcoder was dropped on bytes and error before that step); WebP decode and upload shows up in "ready ms" in the
probe (about 0.8 s on this machine at 1x).

## 8. Reproduce everything (clean checkout, from `celestium-spa/`)

```
npm ci
npm run lint && npm run test && npm run build         # 363 tests; main chunk 178.74 kB gzip, lazy 24.24 kB gzip
npx vite preview --port 5197                           # the production build, for the probe
node scripts/perf/fps-probe.mjs --base http://localhost:5197          # about 12 minutes, writes docs/perf/m0-probe.json
npm run dev -- --port 5199                             # a dev server for the capture scripts below
node scripts/capture/overlap.mjs      [--only 1280x800] [--frames float,stand,dial] [--quick]
node scripts/capture/interact.mjs                      # 24 checks, writes docs/capture/t6/
node scripts/capture/fallback.mjs                      # WebGL forced off, context lost twice
node scripts/capture/faint-count.mjs
node scripts/capture/hero.mjs                          # the stills (docs/capture/t4b/)
node scripts/capture/sheets.mjs [--only scrub,orbit,intro,day]       # contact sheets and the Float-vs-Stand numbers
node scripts/capture/video.mjs --base http://localhost:5197          # needs ffmpeg on the PATH
```

`scripts/capture/regression.mjs` needs a second server running `main` (`git archive main celestium-spa`, a junction to this
`node_modules`, `npx vite --port 5198`); it takes `--main` and `--branch` base URLs. All scripts use `playwright-core` with the
installed Edge (`channel: 'msedge'`), no browser download. No script touches the network except the local servers.
Asset pipeline: `npm run assets:fetch`, `assets:build`, `assets:bakeoff` (needs the masters, see `docs/ASSETS.md`).

## 9. Open questions, risks, next steps

- **Owner decisions:** Float or Stand as the default (D1 stands); whether to accept the ESO credit and the placeholder clouds for M1.
- **Risks:** real-phone fps (open); ignition time on 4G; the main-thread cost under CPU throttle; Sep 22 and small phones lose the
  Milky Way behind the Earth; 4k textures are not committed (Cinematic on a clean checkout uses 2k); PWA: the lazy chunk is
  precached, textures are not, and a returning visitor still sees the old app for one visit after a deploy (the brief lists the PWA reload fix under M1).
- **Next (M1):** ignition starting when the Earth and stars are in; main-thread diet (label writes at 30 Hz, mask per
  degree instead of per segment, snapshot rate); real cloud map; credits in the Menu; Earth-view phase glyph on the Moon label;
  approximate location (D4); coordinate line.
