# Wave E results: the Instrument behind `/?gl=1`

`/cosmos?gl=1` is the old HUD redone in the look of the immersive sky, over the same scene as the landing; `/help?gl=1`
is the Manifesto in the new type. Without `?gl=1` both are the old pages, unchanged. Spec: [`../prd/instrument.md`](../prd/instrument.md).
2026-12-04, on PR #11 as commits (not pushed).

## 1. What was done

| Item | Commits | Proof |
| :-- | :-- | :-- |
| `EQUINOX_TABLE` rows 2029 to 2041 (`scripts/equinox-table.mjs`) | `88cd696` | `lib/astronomy.test.ts`: every row within 2 min of `astronomy-engine` |
| The old HUD's values pinned (the old page's hooks, composed as it composes them) | `ceee7df` | `gl/instrument/hooks.golden.test.ts`: spring, late year, Null Interval, 2031, TRUE_SOLAR, the eject |
| The Instrument and the Manifesto, lazy, behind the flag; the Menu keeps the query | `ebf7829`, `d760323`, `83558f9` | `model.test.ts`; `interact --only instrument` (values equal the old page's DOM, focus, keyboard, touch, layout, reduced motion, links, no neon) |
| The stage: the camera over the dial, and the renderer holding it | `0f1b5ee`, `872e6b5` | `gl/stage.test.ts` (the ring on the given ring within 0.05 px, equinox up, both directions, the Sun's longitude) |
| One page for `/` and `/cosmos`; the flat dial turns the same way | `ce09e2d`, `661b333` | `interact --only stage`; `fallback.mjs`; `overlap.mjs --frames instrument` |
| Frame time and the move (see 3) | `113e249`, `05682dd` | probes below |
| Null Interval on the sky | `7e9bbd4` | `interact --only stage`; `overlap.mjs --frames instrument` |
| Checks | `7c5d779`, `61836ba` | |

## 2. Gates and budgets

| Gate | Result |
| :-- | :-- |
| `npm run lint` | 0 problems |
| `npm run test` | 40 files, 653 tests, all pass (Wave D: 36 files, 595) |
| `npm run build` | passes |
| `regression.mjs` (`/`, `/cosmos`, `/help` without `?gl=1`, against `main`; also `--reduced`; run before `7e9bbd4`, which changes only the lazy chunks) | 18 of 18 viewport-and-route pairs. With `--reduced`, 17 of 18 in each of three runs: one box-filtered pixel 4 levels off (320×568 or 844×390), a pixel two captures of `main` itself also flip |
| `fallback.mjs` | 20 of 20: no WebGL2 and a twice-lost context, on the landing and on the Instrument (flat dial, no 2D sky behind, no credits) |
| `interact.mjs` | The full suite 413 of 413, earlier waves' sections included; after the last change (`7e9bbd4`) the stage and Instrument sections again, 37 of 37 and 47 of 47 |
| `overlap.mjs` | 175 frames and 107 Instrument pages (flat dial with WebGL off, then the sky under the layer): **0 hard overlaps**; names in motion 0 ghosts; the Sun glow over text 8 Stand frames, dimmed (minimum 0.40), as before |

Sizes, gzip kB:

| | `main` | Wave D | Wave E |
| :-- | --: | --: | --: |
| main JS chunk | 175.59 | 179.41 | 180.14 |
| main CSS | 6.04 | 6.24 | 6.24 (byte-identical to Wave D) |
| **Initial route over `main`, JS plus CSS** | | +4.02 | **+4.75** (budget +5) |
| lazy GL chunk (with the settings module it now shares with the pages) | | 47.66 | **50.63** (+2.97; budget for part 2 +4) |
| lazy stylesheet (shared) | | 2.58 | 4.09 |
| the Instrument and Manifesto chunk | | | 10.51 |

Of the main chunk's growth over Wave D, the equinox rows are 0.16; the rest is the route table, the layer slot in
`Landing`, the instrument mode of `SkyScene`, the layer's loader and the Menu's query: +0.73 in all, leaving 0.25 of the +5 for Wave F. No new dependency, binary
asset or third-party request.

## 3. Cost

**Per frame**, 390×844@2, Standard, 4× CPU, headless Edge on a desktop GPU (not a phone: a paired comparison), medians of
rounds interleaved with Wave D's build:

| View | Build | Mean fps | `draw()` p50 ms |
| :-- | :-- | --: | --: |
| `/` (Float) | Wave D | 54.4 | 6.0 |
| `/` (Float) | **Wave E** | 55.1 | 5.8 |
| Dial (`/?gl=1&frame=dial`, five rounds) | Wave D | 58.1 | 5.5 |
| `/cosmos?gl=1` (five rounds) | **Wave E** | 47.2 | 5.9 |

The budget (+1 ms) holds on both. The Instrument's frames cost more than its `draw()`: the page over the sky changes
several times a second.

**The move** (six visits; tap to motion, then frames over the next 1.5 s):

| Move | Tap to motion, median (first) | fps, median (worst) | Median frame | Longest |
| :-- | --: | --: | --: | --: |
| into the Instrument | 161 ms (518) | 34.4 (25.9) | 22 ms | 216 ms |
| back to the sky | 76 ms (127) | 51.6 (45.9) | 18 ms | 110 ms |

Entering has two long frames right after the tap (the page's first layout, then the second render when the existing hooks
replace their placeholder values); after those it runs near 45 fps. (Wave D's System move, for scale: 37 fps, 145 ms.)

**What measuring changed.** The old digit roller (`SlotCounter`, JavaScript every frame) held `/cosmos` at 31 fps; the
roll is now a CSS transform (49 fps). The layer used to appear about 550 ms after the tap: see "Navigation" below.

**Renders** (20 s, temporary counters, desktop): the old page renders every part about 100 times. The Instrument's page
body renders as often (about 5 a second), but only the coordinate line and the flat dial's hand follow it (83 each);
sector 2 (the true Sun), observer, next event and Moon 0, `Landing` 0.

## 4. Decisions made here

- **The table runs to 2041.** The last row is only ever "next", so rows through 2040 alone would have stopped in March
  2040. Also: with rows to 2028 the HUD would have stopped counting on 20 March 2028, not 1 January 2029.
- **The stage** (as approved with the plan, with the four changes): vernal equinox up, counter-clockwise (Mirrored:
  clockwise), the flat dial the same; Credits in the Menu while the sky shows; no ignition; dial fixed and sections
  scrolling on phones. Season marks stand inside the ring, the constellation names outside, on the sky and the flat dial.
- **Null Interval on the sky:** the ring reads NULL and, under the Earth, "alignment pending, 3 d 20 h" (days and hours;
  the full countdown stays under the coordinate line). The stage drops the landing's highlight of the Sun's sector on the
  ring: in the Null Interval it read as a short arc.
- **ρ on the sky** is your meridian, drawn from the Earth while ρ is chosen (the flat dial keeps its hand); the card says so.
- **The pin** is Paris until the Instrument has a location, and the observer panel says whose it is; then it is yours.
- **Copy:** "Civil time needs no location", "Locating", "Location set", "Location denied: staying on civil time" (no
  number on this page uses a default place). "Locate" is offered only while no location is set: the old "Recalibrate"
  did nothing after that.
- **Layouts:** three columns from 1024×600; landscape below that, dial beside the sections; otherwise dial on top. The
  coordinate line shrinks with short windows as well as narrow ones.
- **Rolling digits** on the new pages are `Rolling.tsx` (CSS); the old HUD keeps `SlotCounter`.
- **Navigation.** The router renders navigations in a transition, which React time-slices between GPU frames (a Suspense
  retry too). With `?gl=1` only, `App.tsx` sets React Router's `unstable_useTransitions={false}`, the Instrument layer is
  loaded without `lazy()`, and the landing's Menu fetches it when opened. The default routes keep the router's default.

## 5. Open

- A real phone: frame rate and look of `/cosmos?gl=1` and of the move.
- `unstable_useTransitions` is an unstable React Router option: a later upgrade may rename it (the type check would say).
- Entering the Instrument still has two long frames after the tap (216 ms at most, 4× CPU); the second is the existing
  hooks' second render, which only changing the hooks would remove.
- Stills: `docs/capture/e2/final-*.png` (not committed).
