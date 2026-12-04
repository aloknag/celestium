# Wave D results: "System" behind `/?gl=1`

The same sky seen from the Sun: a fifth view (chip `SYSTEM`, `?frame=system`, or a tap on the Sun; a tap on the Earth comes
back). Everything is behind `?gl=1`; the default landing is unchanged. 2026-12-04, on PR #11 as commits (not pushed).

## 1. What was done

| Item | Commits | Proof |
| :-- | :-- | :-- |
| The Sun-centred model (`lib/skySystem.ts`): positions from `HelioVector`, the log squeeze of distances, orbits as one period of real positions, the line of sight, the fit, the words | `5924966`, `92e21c3`, `241aaea`, `f4e727c` | `skySystem.test.ts` 27: the Earth is the Sun's longitude + 180° (< 0.01°), geocentric longitudes rebuilt from these agree with Wave B's `planetPositions` (< 0.05°), orbits close, the squeeze keeps order, the line swings back around Mars's opposition (both its end and its drawn direction), the whole ring inside its area at seven sizes through the real camera, at any tilt |
| The view and the move (`gl/system.ts`): Earth globe and Moon placed and sized, orbits and sight lines through the hairline program, names, the quiet words, the chip, taps, drags, keys, the Menu | `92e21c3`, `241aaea`, `f4e727c` | `interact --only system` 45 checks; `overlap` System frames |
| Scrub limit per view (System: ±2 years; an offset already further out is never cut) | `92e21c3` | `skyScrub.test.ts` |
| The move kept above 30 fps on a throttled phone, and the stale "EARTH" name it exposed | `62e3a4f`, `8a8b022` | `morph-fps.mjs`; paired probe (`8a8b022` took back 0.8 ms the first change added to Stand); `interact` (no System name left after leaving) |
| System's names keep off every body (each on a free side) | `6b0c703` | screenshots at 320, 390, 844×390, 1280, opposition on a phone included: all six names shown |
| Proof scripts and stills | `241aaea`, `f4e727c`, `c5fecec`, `62e3a4f`, `9d7ab00` | `interact.mjs`, `overlap.mjs`, `fps-probe.mjs --click`, `morph-fps.mjs`, `wave-d.mjs` |

## 2. Gates and budgets

| Gate | Result |
| :-- | :-- |
| `npm run lint` | 0 problems |
| `npm run test` | 36 files, 595 tests, all pass (Wave C: 35 files, 566) |
| `npm run build` | passes |
| `regression.mjs` (default route against `main`) | 6 of 6 viewports clean on the final code (one earlier run showed the known jitter at 844×390, 5 filtered pixels; 5 of 5 repeats clean) |
| `fallback.mjs` | 10 of 10 (no WebGL2; context lost twice) |
| `interact.mjs` | 331 checks: the full run passed 330; the one failure was a Wave C check still expecting four chips, updated and its section re-run (51 of 51). 45 are System: in and out by URL, chip, keyboard and taps (My Sky too); planets on their orbits; sight lines ending at `astronomy-engine`'s longitude; a YEAR run through Mars's retrograde; the orbit drag; arrows; a tap at opposition; reduced motion; the tour; five 44 px chips at 320 px |
| `overlap.mjs` | 175 frames (42 of them System), **0 hard overlaps**; the System frames run again on their own, 0; names in motion 0 ghosts; Sun glow over text 8 Stand frames, each dimmed (minimum 0.40), as before |

Sizes, gzip kB:

| | `main` | Wave C | Wave D |
| :-- | --: | --: | --: |
| main JS chunk | 175.59 | 179.36 | 179.41 |
| main CSS | 6.04 | 6.23 | 6.24 |
| **Initial route over `main`, JS plus CSS** | | +3.96 | **+4.02** (budget +5: 0.98 left) |
| lazy GL chunk | | 42.10 | **47.66** (+5.56; budget for this wave +6) |
| lazy GL stylesheet | | 2.57 | 2.58 |

The main chunk's +0.05 is the fifth chip and its tighter type; `HelioVector` was already inside the shared `astronomy-engine`
module (`GeoVector` uses it). No new dependency, binary asset or third-party request.

## 3. Cost per frame

390×844@2, Standard, 4× CPU throttle, three rounds interleaved with Wave C's build, medians (Stand and My Sky re-measured
after the last fix). Headless Edge on a desktop GPU, not a phone: a paired comparison, not an absolute.

| View | Build | Mean fps | JS in `draw()` p50 ms | GPU ms |
| :-- | :-- | --: | --: | --: |
| Float | Wave C | 50.8 | 6.20 | 1.40 |
| Float | **Wave D** | 53.0 | 6.05 | 1.41 |
| Stand | Wave C | 55.8 | 5.50 | 1.40 |
| Stand | **Wave D** | 55.8 | 5.30 | 1.41 |
| Dial | Wave C | 57.7 | 5.65 | 1.22 |
| Dial | **Wave D** | 57.7 | 5.60 | 1.25 |
| My Sky | Wave C | 56.8 | 5.30 | 1.39 |
| My Sky | **Wave D** | 59.1 | 5.15 | 1.40 |
| System | **Wave D** | 55.6 | 6.80 | 1.02 |
| System, time turning | **Wave D** | 33.9 | 12.70 | 1.02 |

The budget (+1 ms over Wave C in any view that can be compared) holds: no comparable view costs more than in Wave C. While time
turns in System (arrows go a day a tap), every frame redoes the ephemeris and the positions from the Sun.

**The move** (`morph-fps.mjs`, five visits): frame rate over the 1.5 s after the browser has answered the tap.

| Move | fps, median (worst visit) | Median frame | Tap to motion |
| :-- | --: | --: | --: |
| into System (first visit) | 37.3 (36.7) | 16.7 ms | 145 ms |
| back to Float | 40.7 (36.0) | 16.7 ms | 16 ms |

The floor of 30 fps holds in every visit (36 to 49 fps), though single frames reach 50 to 100 ms. A first measurement before
the performance work, which counted the tap's answer too, gave 28 and 29 fps.

## 4. Decisions made here (no documented decision changed)

- **Sight lines bend.** Squeezing distances changes the direction from the Earth to a planet, so a straight line would often end
  in the wrong constellation. The line runs straight from the Earth through the planet, then curves to the ring exactly at the
  ephemeris longitude: not at all at opposition or conjunction, and at most (2026 to 2032) 21° for Venus, 13° for Mercury,
  12° for Mars, 8° for Jupiter and Saturn. While one is drawn, the words say "Squeezed distances bend the sight line" (asked
  for by the coordinator, so the curve is not read as light bending). The Sun's line is straight (it passes through the
  middle).
- **The squeeze:** distance from the Sun = 0.292 + 0.181 ln(AU), in ring radii: Mercury 0.12, Venus 0.23, Earth 0.29, Mars
  0.37, Jupiter 0.59, Saturn 0.70. It makes the inner orbits' eccentricity look larger than it is (Mercury's is visibly off
  centre).
- **The camera** keeps the zodiac ring in the Earth views' scene radius and fits the whole of it into the free part of the
  screen for the current tilt: 50° on wide screens, 35° to 68° on tall ones (as the room allows), 90° (top-down) from the
  Dial; it keeps the Earth view's azimuth, so the ring does not spin during the move.
- **The move** is 1.5 s: the camera and every body are interpolated from the live Earth view (round the Sun, never through
  it), the Moon ring becomes the Moon's orbit, the orbits and sight lines fade in. A mirrored Earth
  flips under a short dip. To or from My Sky it hides under My Sky's own dip. Reduced motion: at once.
- **Time:** dragging the Earth turns the angle round the Sun into time (once round is a year), within ±2 years, and eases back
  as in the Earth views; an arrow tap is a day and holding reaches ten weeks a second.
- **A tap** goes to the nearest body (a planet at opposition stands right by the Earth); the Earth means "go back" (to the view
  you came from). In System a chosen planet's line stays until it is tapped off or another is chosen.
- **While the move runs the names step back** (gone from 0.2 s in until 0.2 s before it lands), the ring's fade near text is
  judged for every fourth segment, and the orbits are sampled in idle moments after the sky is up: moving ~20 DOM names cost a
  phone about as much as the picture.
- **Names in System** are placed on the first side free of bodies, text and other names (the planets' outward from the Sun
  first, the Earth's beside its orbit first), in the order that wins a collision.
- **Words:** "Earth 106° round the Sun · 0.983 AU", then "Not to scale · try YEAR" at NOW ("drag the Earth" on phones and short
  windows, which have no YEAR button), else "Distances and sizes not to scale"; with a planet's line drawn, "Squeezed
  distances bend the sight line" (at NOW on wide screens, "Squeezed distances bend lines · try YEAR").
- **Chips:** five at 320 px with 10.5 px type; each target is 44 px high (the visible pill stays 34 px).

## 5. Things to know, and open items

- On a 390 px phone Mercury's orbit is about 19 px from the Sun's centre, inside its glow.
- During a long snap back (a year of drag), the Moon goes round the Earth several times in under a second.
- The first move into System on a visit starts about 0.15 s after the tap at 4× CPU (the browser answering the tap and the
  first System frame's one-off work); later moves start at once.
- A tap on the Sun in My Sky also enters System.
- **Open:** real-phone frame rate and a look at it on a real phone (`m0-phone-test.md`).

## 6. Stills (gitignored, `docs/capture/wave-d/`)

`system-oblique.png`, `system-topdown.png`, `mars-opposition.png` (with its sight line), `mars-retrograde-strip.png` (December
2026 to May 2027), `phone-system.png`, `phone-320.png` (five chips), `phone-mars.png`, `strip-float-to-system.png` (the move).
Regenerate with `node scripts/capture/wave-d.mjs`.

## 7. Commands

From `celestium-spa/`, with `vite preview` on 5199 (this branch) and 5198 (a build of `main`); the probe's "before" is a build
of `976b6bc` (Wave C) on 5197:

```
npm run lint && npm run test && npm run build
node scripts/capture/regression.mjs && node scripts/capture/fallback.mjs
node scripts/capture/interact.mjs && node scripts/capture/overlap.mjs
node scripts/perf/fps-probe.mjs --views 390x844@2 --tiers standard --throttle 4 --query "&frame=system" [--hold ArrowRight]
node scripts/perf/morph-fps.mjs --runs 5
```
