# Wave C results: "My Sky" behind `/?gl=1`

The ecliptic from where you stand: a fourth view beside Float, Stand and Dial (chip `MY SKY`, `?frame=mysky`). Everything is
behind `?gl=1`; the default landing is unchanged. 2026-12-04, on PR #11 as commits (not pushed).

## 1. What was done

| Item | Commits | Proof |
| :-- | :-- | :-- |
| The flaky overlap at 844×390 Stand (a ring segment within 3 px of the edge): the ring is judged a pixel nearer the edge, since its mask is redone only once it has moved a quarter pixel | `f5aee1a` | `skyMask.test.ts`; sampling the frame 200 times while it sways: 2 hits before (nearest 2.98 px), 0 after (3.94 px) |
| The horizon frame at the pin (`lib/skyHorizon.ts`): east, north and up from the Earth orientation the scene already computes; the Moon's topocentric parallax | `5fc3f00` | `skyHorizon.test.ts` 8, against `astronomy-engine`'s `Equator` + `Horizon` (tests only), 5 pins (both hemispheres, polar) × 5 instants: Sun 0.0025°, Moon 0.0032°, planets within 0.2° (Moon without parallax: 0.98° off) |
| The view model (`lib/skyMySky.ts`): default look, field of view, drag and key turning, ground-drag sign, daylight, words, rise times | `8c8d307` | `skyMySky.test.ts` 19 (the drag sign and rise times checked against the engine) |
| The view: ground and horizon glow, compass, stars and Milky Way in the horizon frame, sky by the Sun's altitude, ecliptic with ticks and 13 names, Sun, phased Moon, planets with the Wave B label and marker rules, chip, keys, transition, words, Menu (location, below the horizon, notes) | `ece09a4`, `35fa299` (trimmed to the budget) | `interact --only mysky` 51 checks; `overlap` My Sky frames |
| Proof scripts and stills | `0035686`, `8e17feb`, `4d1dad3`, `0233154` | `interact.mjs`, `overlap.mjs`, `fps-probe.mjs` (`--query`, `--hold`), `wave-c.mjs` |
| While time turns, the ecliptic's fade skips segments My Sky does not draw (about 0.75 ms a frame at 4× CPU) | `1cd9263` | CPU profile before and after (`profile.mjs --hold ArrowRight`) |

## 2. Gates and budgets

| Gate | Result |
| :-- | :-- |
| `npm run lint` | 0 problems |
| `npm run test` | 35 files, 566 tests, all pass (Wave B: 33 files, 529) |
| `npm run build` | passes |
| `regression.mjs` (default route against `main`) | 6 of 6 viewports clean (same DOM text, canvases and no GPU request; no filtered pixel more than 3 levels from `main`) |
| `fallback.mjs` | 10 of 10 (no WebGL2; context lost twice) |
| `interact.mjs` | 286 of 286 (51 of them My Sky: in and out by chip, key and URL; Sun, Moon and planets against `astronomy-engine`'s horizon coordinates at night, twilight and day; drags, keys, a southern pin, location denied and allowed, reduced motion, the tour) |
| `overlap.mjs` | 133 frames (42 of them My Sky), **0 hard overlaps**, names in motion 0 ghosts; Sun glow over text 8 Stand frames, each dimmed (minimum 0.40), as before; 844×390 Stand repeated 5 times, clean |

Sizes, gzip kB (`main` built from `main`; Wave B tip `73e57c5`):

| | `main` | Wave B | Wave C |
| :-- | --: | --: | --: |
| main JS chunk | 175.59 | 179.26 | 179.36 |
| main CSS | 6.04 | 6.23 | 6.23 (the same file as Wave B) |
| **Initial route over `main`, JS plus CSS** | | +3.86 | **+3.96** (budget +5: 1.04 left) |
| lazy GL chunk | | 36.10 | **42.10** (+6.00; budget for this wave +6) |
| lazy GL stylesheet | | 2.42 | 2.57 |

The main chunk's +0.10 is the fourth chip, its no-wrap style and the snapshot's view name. No new dependency, binary asset or
third-party request. No new `astronomy-engine` export.

## 3. Cost per frame

390×844@2, Standard, 4× CPU throttle, three interleaved rounds, medians. "time turning" holds the Right arrow, so the picture
moves every frame. Headless Edge on a desktop GPU, not a phone: a paired comparison, not an absolute.

| View | Build | Mean fps | JS in `draw()` p50 ms | GPU ms |
| :-- | :-- | --: | --: | --: |
| Float | Wave B | 53.3 | 5.95 | 1.40 |
| Float | **Wave C** | 56.1 | 5.60 | 1.41 |
| Stand | Wave B | 55.4 | 5.70 | 1.31 |
| Stand | **Wave C** | 56.3 | 5.80 | 1.33 |
| Dial | Wave B | 58.5 | 5.30 | 1.22 |
| Dial | **Wave C** | 57.6 | 5.50 | 1.23 |
| My Sky | **Wave C** | 57.7 | 4.85 | 1.42 |
| Float, time turning | Wave B | 40.2 | 10.65 | 1.32 |
| Float, time turning | **Wave C** | 39.9 | 10.70 | 1.42 |
| My Sky, time turning | **Wave C** | 36.2 | 12.20 | 1.41 |

The budget (`draw()` at most 1 ms over Wave B in any view) holds in every still view: the largest rise is Dial's 0.2 ms, and
My Sky is cheaper than Wave B's Float (no Earth to draw). **While time turns, My Sky's `draw()` is 1.5 ms above Float turning**:
there the ecliptic, every name and the planets move across the screen, where in Float only the Earth turns. Wave B did not
measure a turning case, so there is no like-for-like baseline for it.

## 4. Decisions made here (no documented decision changed)

- **The move is a short dip, not a flight.** Over one second the Earth view pushes in towards the pin and dims to dark, then
  the sky comes up as the view lifts from the horizon to its first look (leaving is the reverse). A flight to the ground would
  magnify the 2k-4k Earth maps far past their resolution, the ray-traced globe has no ground-level detail, and a cross-fade
  would draw both views at once. Under reduced motion it switches at once.
- **The first look** faces south from the north and north from the south, about 22° up on a desktop (28° on a phone), with the
  horizon about three quarters of the way down: about 100° across a wide screen, 100° tall on a phone.
- **The air is drawn over everything** (additive), then the ground opaque: a daytime Moon's night side is blue sky, and bodies
  half set are cut at the horizon.
- **The Moon is drawn as a disc facing you**, and the Sun and planets are sized by depth: a 100° rectilinear view stretched the
  sphere into an ellipse and clipped it.
- **The ground drag** turns time the way the sky near the horizon moves: rightward is forward from the north (as in the Earth
  views), leftward from the south. At 0.35 of the short side per radian of sidereal turn, about the Earth drag's pace.
- **Day is muted.** The blue rises from -14° to +10° of the Sun (squared, so twilight stays dim); stars fade between -12° and
  0°, the Milky Way between -18° and -10°.
- **Rise times** come from the present altitude and azimuth and the sidereal turn alone (planet motion ignored): "rises in 3 h
  20 min", rounded to 5 minutes, which needs no time zone.
- **Words:** "Looking south from Paris" (default pin), "from your pin" (`?lat=&lon=`), "from your location"; a second line
  "Daylight hides the stars" while the Sun is up.
- **Use my location** moves the pin in every view (the "you" dot and Stand too); kept in memory only.
- **MONTH and YEAR** hold the sidereal turn, as the globe holds its spin, so the stars do not strobe; the Sun walks the
  ecliptic and the sky goes through day and night.
- Constellation names stand north of the ecliptic and planet names south of it; planets above the horizon but off screen get
  Wave B edge markers. Mercury in the Sun's glow keeps its disc but, as in Wave B, no name.

## 5. Things to know, and open items

- Looking straight up, neither horizon nor compass is in view (the field is 64° to 100° tall); the words say "Looking up".
- A phone's field is about 57° across, so usually only the compass point you face shows.
- The readout's clock is the browser's local time, not the pin's (as in the other views).
- The lazy chunk is at this wave's +6 kB limit (6.00, after trimming from 6.8): the next wave starts with none of it spare.
- **Open:** real-phone frame rate and a look at it on a real phone (`m0-phone-test.md`).

## 6. Stills (gitignored, `docs/capture/wave-c/`)

`night-summer.png` (the galactic centre), `night-planets.png` (Mars and Jupiter), `twilight.png`, `day.png`, `moon-crop.png`,
`south-sydney.png`, `phone-night.png`, `phone-day.png`, `phone-short.png` (844×390), `menu.png`,
`strip-float-to-mysky.png` (the move). Regenerate with `node scripts/capture/wave-c.mjs`.

## 7. Commands

From `celestium-spa/`, with `vite preview` on 5199 (this branch) and 5198 (a build of `main`); the probe's "before" is a build
of `73e57c5` on 5197:

```
npm run lint && npm run test && npm run build
node scripts/capture/regression.mjs && node scripts/capture/fallback.mjs
node scripts/capture/interact.mjs && node scripts/capture/overlap.mjs
node scripts/perf/fps-probe.mjs --views 390x844@2 --tiers standard --throttle 4 --query "&frame=mysky" [--hold ArrowRight]
```
