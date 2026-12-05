# Wave F results

Wave F is "flip and finish" ([`../roadmap.md`](../roadmap.md)). Part 1 is everything that does not need the owner's
decision. Part 2 (making the GPU sky the default, deleting the old HUD) waits for the owner.

## Part 1: polish, checks, docs and the switch, off

2026-12-05, on PR #11 as commits (not pushed). The switch is **off**: default routes are unchanged.

### 1. What was done

| Item | Commits | Proof |
| :-- | :-- | :-- |
| ρ's fastest digit snaps | `cfe0be9` | `interact --only instrument` |
| A lighter first frame entering the Instrument | `298987c` | paired timings (section 3) |
| Planet names measured once | `7b8a011` | CPU profile and paired timings (section 3) |
| The switch, prepared and off | `9079a22`, `f23ebd2`, `e216a12` | `switch.test.ts`, `assets.test.ts`, `glParams.test.ts`; `switch.mjs` on a build with it on (section 4) |
| Credit lines against their source pages | `a9b4ec4` | [`../ASSETS.md`](../ASSETS.md), `credits.test.ts` |
| README and `CLAUDE.md` | `bb920a6`, `47ce27c` | |
| Social preview image | `e8c1e55` | section 6 |

### 2. ρ never looks broken

Before, the third decimal was caught mid-roll in 100 of 100 samples, which reads as a damaged glyph. Now it snaps (0 of
100); the slower digits still roll. Values are identical (the Instrument section still compares them with the old page).
ρ's digits are the coordinate line's, which the flat dial and the dial over the sky share (the dials show it as a hand).

### 3. The two known costs

**Entering `/cosmos`** (390×844@2, 4× CPU, four paired rounds): tap to the third frame 421 → 370 ms median, the first
long frame 138 → 95 ms. The sections now fade in with CSS instead of Framer Motion, and the stage no longer forces a
layout while the page mounts. The second long frame is the coordinate hooks' own re-render just after mounting; changing
the hooks would put the pinned numbers at risk, so it stays.

**My Sky while time turns.** On today's build the gap over Float was 0.8 ms of `draw()` (11.7 against 10.9; Wave C: 1.5).
Each planet name was re-measured, forcing a layout, every time it became an edge marker and back (0.4 ms a frame in the
profile). The widths are now kept by text. Paired before and after, eight of nine pairs favour it, median −0.8 ms, with
runs ±1.5 ms apart; a later set of four rounds still read My Sky 0.7 ms over Float. The largest cost left while time turns
is the planets' ephemeris (about 2 ms a frame), which every view pays.

### 4. The switch, prepared and off

`GPU_BY_DEFAULT` in `src/lib/glDefault.ts` (`false`) is the one place that decides. On: `/`, `/cosmos` and `/help` use the
new pages without `?gl=1`; `?gl=0` gives the Canvas 2D landing and the flat Instrument; the router's navigation setting
follows; the build adds the early requests below to `index.html`; and the old pages drop out of the main chunk (their
source stays). Off: nothing changes (the constant folds away).

Proof against a local build with it on (`git archive` copy, constant flipped, not committed), `switch.mjs` **20 of 20**:
the three pages with no flag; the early requests used, each file fetched once, none lost over six throttled loads;
`?gl=0` end to end with no GPU asset and the flag kept by every link; `?gl=1`; no console errors.

**Early requests.** A short script at the top of `<head>` preloads the GPU chunk and its stylesheet and `fetch()`es the
texture manifest and the Earth map; the renderer takes those answers. A `?gl=0` visit asks for none of them. They are
`fetch()` calls rather than preload links because Chrome rejected a `fetch()` that joined a script-added preload still
downloading (9 of 12 throttled loads lost the Earth map that way).

**Fast 4G** (9 Mbit/s, 170 ms, cache off), Standard, time until the ignition starts, median of three rounds of three runs:

| View | Off (`?gl=1`, no early requests) | On |
| :-- | --: | --: |
| 390×844@2 | 2250 ms | **1535 ms** |
| 1280×800 | 2319 ms | **1631 ms** |

The scene is drawable at about 1120 ms on the phone view (1833 before). On the local server the two do not differ.
Asking for the star catalogue early as well gave nothing (390: 1538 → 1653 ms; 1280: 1720 → 1559 ms, within the noise),
so it is not asked early.

**What a first visit to `/` downloads** with the switch on (phone, Standard, transfer in kB; the service worker's
precache not counted): main script 150.1, main CSS 6.6, GPU chunk 50.9, shared settings 0.9, GPU CSS 4.5, manifest 0.7,
Earth map 340.3, `workbox-window` 2.7, icon 0.8, stars 73.1, night lights 33.8, clouds 101.7, Moon 136.2, Milky Way 39.0,
faint stars 288.3, HTML 1.3: **1230.8 kB in 16 requests** (the brief allows 2.5 MB).

**Sizes**, gzip kB:

| | `main` | Switch off (committed) | Switch on |
| :-- | --: | --: | --: |
| main JS chunk | 175.59 | 180.13 | 149.61 |
| main CSS | 6.04 | 6.24 | 6.24 |
| **Initial route over `main`, JS plus CSS** | | **+4.74** (budget +5) | **−25.8** |
| lazy GL chunk, with the settings module it shares | | 50.80 | 50.80 |
| lazy stylesheet | | 4.13 | 4.13 |
| Instrument and Manifesto chunk | | 10.37 | 34.42 |
| `index.html` | 0.71 | 0.68 | 0.99 |
| First view of `/`, JS plus CSS | 181.6 | 186.4 | 210.8 (**+29.2**) |

With the switch on, the pages chunk grows because the code the old pages shared (the hooks and their libraries) moves
into it, out of main. A first visit to `/cosmos` then loads 245.2 kB of JS and CSS.

**For part 2's budgets**, a proposal from these numbers: first view of `/`, JS plus CSS, at most `main` +35 kB (29.2 now);
first view transfer at most 1.5 MB (1.23 now); ignition on Fast 4G starting within 2 s (1.5 to 1.6 now).

### 5. Credit lines

One line changed: the night lights now carry their release article's own credit (Joshua Stevens, Miguel Román). Blue
Marble, the Moon, the stars and NASA's media terms matched. The old Earth Observatory use-policy page now redirects to
the front page. [`../ASSETS.md`](../ASSETS.md) records each page and what it asks, and a note for the owner on LROC's
terms if Celestium becomes commercial.

### 6. Social preview

`public/dashboard.png`, same name and 1900×912, now shows the immersive sky on the evening of the 2027 March equinox from
the default pin (`?gl=1&cap=1&intro=0&tour=0&q=standard&t=2027-03-20T20:00:00Z`). To fit a 256-colour PNG, the renderer's
film grain was taken out first (a 3×3 median wherever it differs by at most 6 levels). 623 kB (the old one: 192 kB). The
meta tags are unchanged; services that cached the old preview by its address need a re-scrape after deploy.

### 7. Gates

One run, one after another, on the final code (switch off unless said).

| Gate | Result |
| :-- | :-- |
| `npm run lint` | 0 problems |
| `npm run test` | 42 files, 661 tests, all pass (Wave E: 40 files, 653) |
| `npm run build` | passes |
| `regression.mjs` (`/`, `/cosmos`, `/help` against `main`) | 17 of 18 pairs; with `--reduced`, 18 of 18. The miss is `/` at 320×568: one box-filtered pixel 4 levels off. Run six more times on that pair, `main` differed from itself by the same pixel twice (the known jitter) |
| `fallback.mjs` | 20 of 20 |
| `interact.mjs`, full | 416 of 416 |
| `overlap.mjs`, full | 175 frames and 107 Instrument pages: **0 hard overlaps**; the Sun's glow over text in 8 frames, dimmed (minimum 0.40), as before |
| `switch.mjs` (a build with the switch on) | 20 of 20 |

### 8. Left for part 2

- The real-phone frame rate (gate: at least 45 fps median at Standard).
- The default view (Float or Stand) and orientation (physical or mirrored).
- Analytics (D8).
- Then: flip `GPU_BY_DEFAULT`, set the budgets, decide on deleting the old HUD, and drop "opt-in" from README and
  `CLAUDE.md`.
