# Wave B results: the planets ("Wanderers") behind `/?gl=1`

Branch `feat/immersive-webgl`, commits after `d63e743`. Everything is behind `?gl=1`; the default route is `main`'s (section
2). Measured on the same Windows 11 laptop as Wave A (4 cores, Intel Iris Xe, Edge through `playwright-core`), against
production builds served with `vite preview`. **Directional: one laptop, no real phone.**

## 1. What was done

| Item | Commits | Proof |
| :-- | :-- | :-- |
| B1 ephemeris (`lib/skyPlanets.ts`): apparent geocentric ecliptic longitude and latitude, distance in AU and light-minutes, magnitude, angle from the Sun, morning or evening, retrograde, constellation (13 sectors); memoised per second of model time | `9888814`, `a664098` | `skyPlanets.test.ts`, 21: direct engine calls, an RA/Dec route sharing no code, `SearchRelativeLongitude`, `SearchMaxElongation`, Mercury ≤ 28°, Venus ≤ 47.9°, retrograde at opposition, two sign flips and the almanac's stretch per synodic loop, magnitudes; five deliberate breakages all caught |
| B2 drawing: five discs on the ring (one instanced draw), size, glow and tint from magnitude, names inside the ring, the dimmer name gives way, a planet in the Sun's glow has none | `6b24875`, `89b2348` | `skyPlanetLook.test.ts` 13, `planets.test.ts` 19; `interact` checks positions against an independent projection (worst 0.06 px), Mirrored included |
| B3 Wanderers in the Menu: five rows (distance, constellation, sky and angle, magnitude, retrograde) that follow the instant shown; a row closes the Menu and rings the planet | `a0dedc9` | `skyWanderers.test.ts` 6; `interact` checks every row against the engine at the instant shown (also after a YEAR run), the highlight, reduced motion, keyboard |
| B5 edge markers for every planet beyond the screen; B6 no planet name over another | `49da186`, `5c78569`, `fe86cec` | `skyEdgeMarkers.test.ts` 15; `interact` markers (390×844 and 320×568, two dates, Float, Stand, Dial, Mirrored, reduced motion); `overlap` runs the names in motion through the Mars–Jupiter approach and fails without the fix (tried: 3 ghost samples) |
| Per-frame cost back within budget (section 3) | `dc86204`, `7ecf3a5` | paired fps probe and CPU profile; `planets.test.ts` (the cache) |
| Proof scripts and stills | `de47325`, `ce52d61` | `scripts/capture/wave-b.mjs`; `interact.mjs`, `overlap.mjs` extended |

B4 (tap a planet on the sky) is not built: the renderer picks no bodies on a tap, so it is not the cheap extension asked for.

## 2. Gates and budgets

| Gate | Result |
| :-- | :-- |
| `npm run lint` | 0 problems |
| `npm run test` | 33 files, 529 tests, all pass (Wave A: 28 files, 455) |
| `npm run build` | passes |
| `regression.mjs` (default route against `main`) | 6 of 6 viewports clean on the final code (earlier runs showed the known flake once or twice: 1 to 5 pixels off by 4 levels at 844×390, or 23 at 1280×800 with main against main 20 at another size) |
| `fallback.mjs` | 10 of 10 (no WebGL2; context lost twice) |
| `interact.mjs` | 235 of 235 on the final code (126 of them the planets: positions, Menu, highlight, YEAR, conjunction, Mirrored, keyboard, the phone markers) |
| `overlap.mjs` | 91 frames, **0 hard overlaps**, names in motion 0 ghosts; Sun glow over text 8 frames, each dimmed by the renderer (minimum 0.40), as in Wave A |

Bundle sizes (gzip, kB; `main` is `a7899e9`, the Wave A tip `d63e743`, built the same way):

| | `main` | Wave A tip | Wave B |
| :-- | --: | --: | --: |
| main JS chunk | 175.59 | 179.24 | 179.27 |
| main CSS | 6.04 | 6.23 | 6.23 |
| **Initial route over `main`, JS plus CSS** | | +3.84 | **+3.87** (budget +5: 1.13 left for the remaining waves) |
| lazy GL chunk | | 30.36 | **36.10** (+5.74; budget for this wave +6) |
| lazy GL stylesheet | | 2.28 | 2.42 |

The main stylesheet is byte-identical to the Wave A tip's. The main JS chunk differs by 0.03 kB (export names the lazy chunk
now imports).

## 3. Cost per frame

`fps-probe.mjs --tiers standard --secs 8`, three interleaved rounds of the Wave A tip (`d63e743`) and this branch, medians:

| View, CPU | Build | Mean fps | Median frame ms | p95 ms | JS in `draw()` p50 ms | GPU ms | Render scale |
| :-- | :-- | --: | --: | --: | --: | --: | --: |
| 390×844@2 1× | Wave A tip | 60.1 | 16.6 | 17.0 | 0.60 | 1.39 | 1.00 |
| 390×844@2 1× | **Wave B** | 60.1 | 16.6 | 17.0 | 0.70 | 1.40 | 1.00 |
| 390×844@2 4× | Wave A tip | 56.1 | 16.7 | 33.2 | 5.30 | 1.39 | 1.00 |
| 390×844@2 4× | **Wave B** | 56.0 | 16.7 | 33.3 | 5.50 | 1.39 | 1.00 |
| 1920×1080@2 1× | Wave A tip | 40.6 | 16.8 | 49.7 | 2.00 | 6.94 | 0.95 |
| 1920×1080@2 1× | **Wave B** | 39.7 | 16.9 | 49.7 | 2.30 | 7.06 | 0.95 |
| 1920×1080@2 4× | Wave A tip | 31.5 | 33.3 | 50.0 | 12.25 | 7.41 | 1.00 |
| 1920×1080@2 4× | **Wave B** | 30.3 | 33.3 | 50.1 | 13.10 | 7.41 | 1.00 |

**The budget case (390×844@2, Standard, 4×): +0.2 ms of `draw()` JavaScript, budget +1 ms.** The three rounds read 4.5, 5.5,
5.3 before and 5.8, 5.5, 5.2 after: one laptop's noise is as large as the difference. 1920×1080 is GPU-bound on this
integrated GPU, as in Wave A.

The first complete build of this wave cost **+1.65 ms** of `draw()` JavaScript at 390×844 4× (5.10 → 6.75 ms), over the +1 ms
budget. A CPU profile put it in the planet layer (screen data, names, marker placement) being redone every frame while the idle
sway moves the ring about a twentieth of a pixel a frame; `dc86204` redoes it only when the picture has moved (as the ring's
own fade does) and `7ecf3a5` raises that to half a pixel and skips the label updater while nothing changes. The numbers above
are with both.

## 4. Decisions made here (no documented decision changed)

- **Magnitudes are worked out in the lazy path, not with `Illumination()`.** astronomy-engine is one module shared with the
  HUD, so an export only the GL path calls still lands in the main chunk: `Illumination` alone added 0.68 kB gzip there. The
  formulas are ported (tests hold them equal to `Illumination` to nine decimals); `CLAUDE.md` now warns about this.
- The planets sit on the ring by ecliptic longitude (latitude is not drawn), like the Sun; positions are apparent (light time
  and aberration). Retrograde is the sign of that longitude's change over one day.
- Names go just **inside** the ring (constellation names are outside). A name that would overlap a stronger one is cut at
  once rather than faded through it: the Moon's, the Sun's sector's, a brighter planet's, the chosen planet's.
- Beyond the screen a planet's name stands at that edge with an arrow, level with it, off the text and the other names, at
  most 200 px along from its level; on the top and bottom edges it may also step inward (at most 180 px), past the
  sentence and the controls on a desktop in Stand. A planet only **behind the readout text** keeps no name there (as the ring fades
  there); the Menu still lists it. This happens in Stand on a 320×568 phone, for instance.
- A row closes the Menu by sending it Escape, so the Menu component in the main chunk is untouched.

## 5. Things to know, and open items

- One full `overlap` run before the per-frame changes had a single ring-hairline segment within 3 px of the edge at 844×390
  Stand (the ring, not this wave's drawing); two re-runs of that size and the final full run were clean.
- Planet names and edge markers are placed again once the ring has moved half a pixel, so a name can trail its disc by less
  than that.
- The YEAR check asserts the retrograde loops of Mercury, Mars and Jupiter (and none for Venus); Saturn moves too slowly at
  its station for the 0.1° the test geometry is published to.
- The overlap run's YEAR pass clicks the (hidden) YEAR chip on the phone size, which a phone user cannot; dragging the Earth
  drives the same code.
- **Open:** real-phone frame rates and a look at the markers on a real phone (`m0-phone-test.md`).

## 6. Stills (gitignored, `docs/capture/wave-b/`)

`default-today-1280x800.png`, `default-spread-1280x800.png`, `default-today-390x844.png`; `conjunction-1280x800.png`,
`conjunction-crop.png`, `conjunction-jupiter-chosen-crop.png` (Venus and Jupiter, 10 November 2028);
`strip-jupiter-mars-year.png` (the YEAR loops, 29 Nov 2026 to Apr 2027); `menu-wanderers-390x844.png`, `-1280x800`,
`-320x568`; `mirrored-spread-1280x800.png`; `phone-markers-today-390x844.png`, `-today-320x568`, `-spread-390x844`,
`phone-markers-saturn-chosen-390x844.png`. Regenerate with `node scripts/capture/wave-b.mjs`.

## 7. Commands

From `celestium-spa/`, with `vite preview` on 5199 (this branch) and 5198 (a build of `main`); the probe's "before" is a build
of `d63e743` on 5197:

```
npm run lint && npm run test && npm run build
node scripts/capture/regression.mjs && node scripts/capture/fallback.mjs
node scripts/capture/interact.mjs && node scripts/capture/overlap.mjs
node scripts/capture/overlap.mjs --approach-only
node scripts/perf/fps-probe.mjs --views 390x844@2,1920x1080@2 --tiers standard --throttle 1,4 --secs 8
```
