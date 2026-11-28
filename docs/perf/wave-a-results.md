# Wave A results: M0 made shippable behind `/?gl=1`

Branch `feat/immersive-webgl`, 21 commits after `796b608` (the roadmap). Everything new is behind `?gl=1`; the default
route is `main`'s Canvas 2D landing, apart from the PWA fix (A7), which is non-visual. The commits are listed in section 1.

Measured on one Windows 11 laptop (4 cores, Intel Iris Xe, Edge through `playwright-core`, `channel: 'msedge'`), against
production builds served with `vite preview`. **Directional: one laptop, a desktop GPU driver, no real phone.** The
machine was shared and was sometimes busy, so every before/after pair below was run back to back against two servers (the
old build and the new one), interleaved where the numbers are small, and the noise is stated where it matters. A real
phone is still the open item of `m0-phone-test.md`.

## 1. What was done

| Item | Commit | Proof |
| :-- | :-- | :-- |
| A10 Earth: Physical or Mirrored, a live Menu row; `?hand=mirror` sets the start | `c21cda0` | `interact --only menu` 19 checks; unit tests (`glParams`, `glSettings`, `skyHeading`) |
| A5 keys: left and right turn time, N back to now, Space pauses (amber PAUSED), M the Menu; focus rings, names | `3d1589a` | `interact --only keys` 14 checks; `skyTimeKeys` tests |
| (the GL utilities moved to a lazy stylesheet, scoped under `.gl-root`) | `655a07b` | section 2, bundle sizes |
| A9 auto tour: Float, Stand, Dial after 12 s untouched; any input stops it | `55150ac` | `interact --only tour` 16 checks, end to end in about a minute; `skyTour` tests; `tour-frames.png` |
| A11 Moon label with its phase as the Earth sees it | `66bf874` | `interact --only moon` 11 checks; `skyMoonGlyph` tests at the eight principal phases; `moon-phases.png` |
| A1 credits in the Menu | `ac99487`, then the notice of changes `6c84bf8` (section 8) | `interact --only credits` 7 checks; `credits.test.ts` fails when the manifest ships an asset with no credit |
| A2 ignition starts when the Earth and the stars are drawable | `37812eb` | section 4 |
| A3 resolution scaling tells CPU from GPU | `a7c0da2` | section 5; `skyQuality` tests (simulated CPU-bound and GPU-bound runs, with and without a timer) |
| A4 main-thread diet | `48f8284` | section 6; `skyMemo` tests |
| A6 phone title card centred and balanced from 320 px | `82f9b75` | `interact --only title` 16 checks at five viewports; `title-before-after.png` |
| A7 PWA reload fix, in its own commit (`src/main.tsx` and the plugin's client types) | `9ee876f`, repro in `80742d4` | section 7 |
| A8 `CLAUDE.md`: the GPU landing, in 29 lines | `6ec644d` | nothing else in the file changes |
| The Menu opens over the point-of-view chips, not under them | `83582cd` | stills at 390x844 and 320x568 |
| Test hygiene: a 30 s timeout for the heavy framing file; interact polls instead of sleeping; the stills script; ignition-timing takes a tier and prints a waterfall | `ed1b810`, `92ec97d`, `98f59a1`, `d588119`, `482b2c5` | |

## 2. Gates and budgets

| Gate | Result |
| :-- | :-- |
| `npm run lint` | 0 problems |
| `npm run test` | 28 files, 455 tests, all pass (436 at the first checkpoint, `ac99487`) |
| `npm run build` | passes (`tsc -b`, then `vite build`) |
| `regression.mjs` (default route against `main`) | 6 of 6 viewports: same DOM text, same canvas count, no GPU request, no GPU canvas, no filtered pixel more than 3 levels away. One run showed 5 filtered pixels off by 4 levels at 844x390 (main against main: 0); the rerun had 0 at all six, which is the flake the roadmap warns about |
| `fallback.mjs` | 10 of 10 (no WebGL2; context lost twice) |
| `interact.mjs` | 108 of 108 in the full run at `d588119` (ignition 6, scrub 5, tilt 4, chips 3, menu 19, keys 14, tour 16, moon 11, credits 6, title 16, reduced motion 4, a11y 2, reset 1, YEAR 1); `--only credits,menu` again after the credits notice: 22 of 22 |
| `overlap.mjs` | 91 frames checked, **0 hard overlaps**; 8 Sun-glow-over-text frames, each dimmed by the renderer (minimum 0.40), as in M0 |
| `fps-probe.mjs --throttle 1,4 --secs 8` | section 6, raw numbers in `wave-a-probe.json` |

Bundle sizes (gzip, from the build output; `main` is `a7899e9` built the same way):

| | `main` | this branch without A7 | this branch (A7 included) |
| :-- | --: | --: | --: |
| main JS chunk | 175.59 kB | 179.18 kB | 179.24 kB |
| main CSS | 6.04 kB | 6.23 kB | 6.23 kB |
| **Initial route, JS plus CSS** | | **+3.78 kB over `main`** (JS +3.59, CSS +0.19) | +3.84 kB; `index.html` is 0.03 kB smaller (one script tag fewer) |
| Lazy GL chunk | | 30.24 kB (M0: 24.24) | 30.24 kB |
| Lazy GL stylesheet | | 2.28 kB | 2.28 kB |
| `workbox-window` (A7), loaded after the page load | | | 2.37 kB |

The budget is at most +5 kB over `main`: **+3.78 kB, 1.22 kB of headroom** (M0 was +3.72, so all of Wave A on the initial
route costs 0.06 kB; the Menu content, the credits, the keys, the tour and the Moon glyph are in the lazy chunk or in GL-only
`lib/` modules). A7's cost is reported apart, as agreed: +0.06 kB on the initial route and a 2.37 kB chunk that every visit
fetches once the page has loaded. The lazy stylesheet exists because Tailwind classes used under `src/gl/` had leaked
0.8 kB into the main CSS; it is scoped under `.gl-root` (and the GL-owned DOM is wrapped in it), because an unscoped later
sheet overrode `md:block` on the wordmark.

## 3. How to read the numbers

`scripts/perf/fps-probe.mjs` (frame rate and per-frame times), `scripts/perf/ignition-timing.mjs` (navigation to the
ignition, with `--waterfall` for the requests) and `scripts/perf/profile.mjs` (a V8 CPU profile of the main thread) all
read what the page keeps for itself or what Chrome reports. CPU throttling slows the main thread, not the GPU. Where a
before and an after are compared, they are medians or means of paired runs.

## 4. A2: the ignition starts when the Earth and the stars are drawable

Milliseconds from navigation, median of 5 per cell, old build against new build, run back to back
(`ignition-timing.mjs`). "Starts" is when the GPU canvas becomes visible (after the 400 ms dip); "settled" is when the title
card has faded away and the ignition is over. Fast 4G is 9 Mbit/s down, 1.5 up, 170 ms round trip, cache off.

**Standard tier (2k maps, which is what a phone gets, and what a clean checkout has):**

| View | Network | Drawable, before to after | Starts, before to after | Settled, before to after |
| :-- | :-- | --: | --: | --: |
| 1280x800 at 1x | local | 916 to 691 | 1332 to 1100 (**-232**) | 3891 to 3660 |
| 1280x800 at 1x | Fast 4G | 2398 to 1861 | 2820 to 2278 (**-542**) | 5375 to 4845 |
| 390x844 at 2x | local | 696 to 541 | 1114 to 953 (**-161**) | 3673 to 3515 |
| 390x844 at 2x | Fast 4G | 2344 to 1815 | 2760 to 2229 (**-531**) | 5323 to 4792 |

**The page's own tier on this machine (Cinematic: it finds the untracked 4k maps in `public/tex/4k/`, which a clean
checkout does not have; measured earlier the same day, so the absolute numbers are higher):**

| View | Network | Starts, before to after | Settled, before to after |
| :-- | :-- | --: | --: |
| 1280x800 at 1x | local | 1843 to 1467 (**-376**) | 4416 to 4024 |
| 1280x800 at 1x | Fast 4G | 4668 to 3635 (**-1033**) | 7227 to 6192 |
| 390x844 at 2x | local | 2182 to 1609 (**-573**) | 4741 to 4168 |
| 390x844 at 2x | Fast 4G | 4501 to 3705 (**-796**) | 7061 to 6263 |

Skip-on-input and reduced motion are untouched (`interact --only ignition,reduced`).

**What the rest of the time on Fast 4G is made of** (`--waterfall`, Standard tier, one phone-sized run of the new build,
2322 ms to the start): it is a chain of dependent requests more than one big transfer.

| From to (ms) | What |
| :-- | :-- |
| 0 to 583 | the page's own code: HTML, the 175 kB main chunk and the stylesheet (one round trip and the transfer) |
| 583 to 969 | React mounts and paints, then the lazy GL chunk (30 kB) is asked for (a second round trip) |
| 969 to 1234 | the chunk runs, the WebGL context starts, the manifest is asked for (a third) |
| 1234 to 1833 | the Earth map (332 kB) and the catalogue stars (71 kB) go out together (a fourth round trip and 0.4 s of bytes) |
| 1833 to 1907 | decode and upload; the scene is drawable |
| 1907 to 2322 | the designed 400 ms dip, then the ignition starts |

So about 0.7 s is four round trips, about 0.55 s is bytes on the wire (0.36 s of them the first textures), 0.4 s is the dip, and
about 0.6 s is the page's own JavaScript and the GL start-up. On the Standard tier the transfer of assets is therefore not
what dominates; the serial order is. With the 4k maps (Cinematic on this machine, the second table) the Earth map alone is
993 kB, 1.2 s on that link, and is the single largest item. The remaining levers are not in Wave A, and the first two would
change the default route's HTML, so they need a decision: hint the lazy chunk and the manifest from `index.html` (about one
round trip each), inline the manifest into the chunk (one round trip, about 0.2 s), and ask for the Earth map as soon as the
chunk starts rather than after the manifest.

## 5. A3: resolution scaling tells CPU from GPU

`DRS` lowers the render scale only when the frame is late **and the pixels are what make it late**. The page's own draw
time is always known; the GPU's comes from `EXT_disjoint_timer_query_webgl2` where the browser has it (Chromium, desktop
and Android; not Safari or Firefox). The slower of the two sets the pace; when neither fills 30 % of the frame interval,
what is left is presentation, which grows with the canvas, so the pixels are blamed. A CPU-bound frame holds the scale,
and a scale lowered earlier creeps back up. The 5 s / 20 fps watchdog is unchanged.

**The first version of this rule was wrong, and the probe found it.** It compared the GPU's time with the frame interval
(GPU at least 60 % of it means GPU-bound). On 1920x1080 at 2x, Cinematic, the interval snaps to the vsync: 33 ms for 3.9 ms
of JavaScript and 13.3 ms of GPU time, so the GPU's share was 40 % and the frame was called CPU-bound, and the scale stayed
near 1 at 18 fps. The rule above fixes it; that exact frame is a unit test.

**CPU-bound: phone view, 390x844 at 2x, Standard, CPU throttle.** Old build against new build, two rounds each, and the
new build once more with the GPU timer hidden from the page (`--no-gpu-timer`, the Safari and Firefox path):

| Throttle | Old: scale, fps, JS ms | New (timer): scale, fps, JS ms, blamed | New (no timer) |
| :-- | :-- | :-- | :-- |
| 5x | 0.5, 27.9, 16.2 and 0.5, 20.8, 20.3 | **1**, 26.1, 17.6, cpu and **1**, 20.1, 22.0, cpu | **1**, 26.0, 18.2, cpu |
| 6x | 0.5, 23.7, 20.3 and 0.5, 14.9, 30.9 (fell back) | **1**, 23.2, 18.7, cpu and **1**, 13.9, 30.4, cpu | **1**, 15.8, 27.6, cpu (fell back) |

The old controller halved the resolution and bought nothing: the frame rate is the same either way. Now the scale holds at 1.
The watchdog still hands the page back to Canvas 2D when a phone sits under 20 fps for 5 s, as before.

**GPU-bound: 1920x1080 at 2x, Cinematic, no throttle.** The scale still drops to the floor, with the timer (GPU 8.2 to
9.8 ms at that scale, blamed `gpu`) and without it:

| | Scale | fps (mean) | Median frame |
| :-- | --: | --: | --: |
| Old build, two runs | 0.5, 0.5 | 21.6, 20.2 | 33.5, 33.5 ms |
| New build, timer, three interleaved rounds | 0.5, 0.5, 0.5 | 24.0, 23.6, 21.2 | 33.4, 33.4, 33.6 ms |
| New build, timer hidden, the same rounds | 0.5, 0.5, 0.5 | 23.4, 22.1, 21.4 | 33.4, 33.5, 33.4 ms |

The timer costs nothing measurable (the last two rows are one build, interleaved). In two earlier paired rounds the new build's
median frame was 49.6 ms against the old build's 33.5 ms on this cell; the six interleaved runs of the same build above, and
the full matrix in section 6 (33.3 ms), do not repeat it, so it is taken as the ordering and the load of that run, but it was
seen twice and is said here.

## 6. A4: main-thread diet, and the whole probe

The profile (`profile.mjs`; an unminified build of the same code; 390x844 at 2x, Standard, 4x CPU throttle, 8 s, the
`?perf=1` overlay on, which costs about 1 ms a frame in both) put the thread's frame in four places:

| Where | Before, ms per frame (under 4x) | After |
| :-- | --: | --: |
| `maskAlpha` and `updateMask` (540 segments a frame) | 2.2 and 0.5 | 0.3 and out of the top rows |
| astronomy-engine (`AddSol`, `CalcMoon`, `VsopFormula`, `Libration`, ...) | about 1.6 in the top rows | out of the top rows |
| `setTitle` (the ignition card, off for the whole session) | 0.24 | 0 |
| the browser's own work (`(program)`: style, layer tree, commit) | 13.8 | 11.9 (a Chrome trace: the label writes cost 2.5 to 3 ms of this in Float, and nothing in the Dial) |
| `draw()` JavaScript, p50 | 11.6 and 13.7 | 7.4 and 7.5 |
| busy thread per frame | 30.8 and 33.8 | 23.5 and 24.5 |

What changed, with no visual change: the ephemeris is asked for again only when model time has moved a quarter of a second
(`lib/skyMemo.ts`; scrubbing, the DAY / MONTH / YEAR rates and a jump back are always computed afresh, and the default
landing never uses it); the hairline's fade mask is redone only when twelve probe segments say the ring has moved a quarter
of a pixel, or the text rectangles, the screen or the ring's size changed; a name moves on the page once it is a quarter of
a pixel from where it was drawn; the title card is not rewritten while it is off. The same static scene (reduced motion,
frozen time) from the old and the new build differs by no more than the old build does from itself between two runs
(at most 3 of 255 on 0.04 to 0.3 % of the pixels, in both comparisons); in motion a name or the fade lags by at most a
quarter of a pixel.

**Before and after, three interleaved rounds, phone view (`fps-probe.mjs`, Standard):**

| Throttle | Build | Mean fps | Median frame | p95 | JS in `draw()` p50 |
| :-- | :-- | --: | --: | --: | --: |
| 4x | before | 34.7 | 33.2 ms | 55.5 ms | 12.7 ms |
| 4x | **after** | **50.1** | **16.7 ms** | 33.4 ms | **6.1 ms** |
| 1x | before | 58.5 | 16.7 ms | 16.9 ms | 1.5 ms |
| 1x | after | 59.1 | 16.6 ms | 16.9 ms | 0.7 ms |

M0's number for this case was 41 to 45 fps mean at 4x; the matrix below has it at 52 to 56.

**The probe matrix, M0 against Wave A** (`fps-probe.mjs --throttle 1,4 --secs 8`, three viewports, three tiers; M0 was
measured on another day on the same machine, so read the 1x rows as the baseline and the 4x rows as directional):

| Viewport | Tier | CPU x | M0 fps | Wave A fps | M0 p50 / p95 ms | Wave A p50 / p95 ms | M0 JS ms | Wave A JS ms | M0 scale | Wave A scale | Wave A GPU ms | Blamed |
| :-- | :-- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | :-- |
| 1280x800 at 1x | lite | 1 | 60.1 | 59.7 | 16.7 / 16.8 | 16.7 / 16.9 | 1.6 | 0.7 | 1 | 1 | 1.55 | gpu |
| 1280x800 at 1x | lite | 4 | 36.4 | 48.6 | 33.2 / 50 | 16.7 / 33.5 | 12.4 | 6.55 | 0.5 | 1 | 1.57 | cpu |
| 1280x800 at 1x | standard | 1 | 60.1 | 59.5 | 16.6 / 16.8 | 16.6 / 16.9 | 1.5 | 0.7 | 1 | 1 | 1.35 | gpu |
| 1280x800 at 1x | standard | 4 | 37.1 | 50.6 | 33.2 / 49.9 | 16.7 / 33.4 | 13 | 6.4 | 0.5 | 1 | 1.76 | cpu |
| 1280x800 at 1x | cinematic | 1 | 60.1 | 60.1 | 16.7 / 16.8 | 16.6 / 17 | 1.6 | 0.6 | 1 | 1 | 1.59 | gpu |
| 1280x800 at 1x | cinematic | 4 | 36.1 | 49.8 | 33.2 / 49.9 | 16.7 / 33.4 | 13.7 | 6.6 | 0.5 | 1 | 1.81 | cpu |
| 1920x1080 at 2x | lite | 1 | 60.1 | 60.1 | 16.7 / 16.8 | 16.7 / 17 | 2 | 0.95 | 1 | 1 | 2.78 | gpu |
| 1920x1080 at 2x | lite | 4 | 32.4 | 40.2 | 33.3 / 50 | 16.8 / 50 | 14.8 | 8.7 | 0.5 | 1 | 3.02 | cpu |
| 1920x1080 at 2x | standard | 1 | 38.8 | 36.9 | 16.9 / 49.8 | 16.9 / 50.1 | 3 | 2.2 | 0.95 | 0.75 | 5.61 | gpu |
| 1920x1080 at 2x | standard | 4 | 29.7 | 27 | 33.3 / 66.6 | 33.3 / 66.6 | 16.6 | 14.3 | 0.5 | 1 | 7.33 | cpu |
| 1920x1080 at 2x | cinematic | 1 | 32.8 | 27.4 | 33.2 / 50.2 | 33.3 / 66.9 | 3.2 | 2.5 | 0.5 | 0.5 | 8.39 | gpu |
| 1920x1080 at 2x | cinematic | 4 | 24.9 | 23.5 | 33.4 / 66.6 | 33.4 / 83.3 | 19.2 | 17 | 0.5 | 0.9 | 10.1 | cpu |
| 390x844 at 2x | lite | 1 | 60.1 | 60.1 | 16.7 / 16.8 | 16.6 / 17 | 1.3 | 0.6 | 1 | 1 | 0.58 | gpu |
| 390x844 at 2x | lite | 4 | 44.9 | 55.6 | 16.7 / 33.4 | 16.7 / 33.3 | 10.6 | 5.35 | 0.85 | 1 | 0.71 | cpu |
| 390x844 at 2x | standard | 1 | 60.1 | 60.1 | 16.7 / 16.8 | 16.6 / 16.9 | 1.4 | 0.6 | 1 | 1 | 1.12 | gpu |
| 390x844 at 2x | standard | 4 | 42.1 | 54.3 | 16.7 / 33.4 | 16.7 / 33.3 | 11.9 | 5.7 | 0.85 | 1 | 1.39 | cpu |
| 390x844 at 2x | cinematic | 1 | 60.1 | 60.1 | 16.6 / 16.8 | 16.6 / 16.9 | 1.5 | 0.6 | 1 | 1 | 1.71 | gpu |
| 390x844 at 2x | cinematic | 4 | 41.6 | 52.2 | 16.7 / 33.4 | 16.7 / 33.3 | 11.6 | 6.4 | 0.85 | 1 | 2.25 | cpu |

Read it two ways. The phone-sized and laptop-sized views gain 10 to 13 fps at 4x, with JavaScript per frame cut about in
half. The 4K-class canvas (1920x1080 at 2x) is GPU-bound on this integrated GPU at 1x (scale 0.75 and 0.5, the same frame
rates as M0 within the machine's noise) and is CPU-bound at 4x; the scale now holds there (1, 0.9) where M0 halved it for no
gain, and the frame rate is the same. The "blamed" column is the controller's reading at the end of the window.

## 7. A7: the PWA reload fix

`registerType` is `'autoUpdate'`: after a deploy the installed worker answers the first visit from its precache (the old
page), updates in the background, takes control, and nothing reloaded the page. Importing `registerSW` from
`virtual:pwa-register` registers through `workbox-window`, which reloads once when the update takes control. The commit
touches `src/main.tsx` and `tsconfig.app.json` (the plugin's client types) and nothing else, so it can go to `main` alone.

The repro (`scripts/pwa/repro.mjs`) builds a revision into a folder with its page title changed, serves two builds from one
origin with a root that flips at runtime (every file `Cache-Control: max-age=0, must-revalidate`, unknown paths answered
with `index.html`), and drives one browser context through: visit the old build, flip, visit, visit again.

| Visit | Without the fix (the commit before) | With the fix |
| :-- | :-- | :-- |
| 1, installs | "build A" | "build A" |
| 2, the first after the deploy | at load "build A", **after 6 s "build A"** | at load "build A", **after 6 s "build B"** (one reload, 3 navigations) |
| 3, the next | "build B" | "build B" |
| Verdict | **STUCK**, exit 1 | **OK**, exit 0 |

The first visit after a deploy still paints the old page for an instant, then reloads once into the new one. A client that
already holds the current worker has the old page without this code, so it needs one manual reload (or one more visit) to
pick it up; after that every deploy lands on the first visit.

## 8. Credits, and the notice of changes

The Menu's Credits (with the GPU landing only): ESO/S. Brunier for the Milky Way (CC BY 4.0, with a link to the licence),
NASA Earth Observatory for the Earth and its night side, NASA/GSFC/Arizona State University for the Moon, the Yale Bright
Star Catalogue via NASA HEASARC, and a line that the clouds and the faintest stars are procedural. Each credited work says in
a few words what was changed, because CC BY 4.0 asks that changes are indicated: the Milky Way "stars removed, band
isolated, resized and recompressed for the web"; the Earth "resized and recompressed for the web"; the night side "noise
cleaned, glow added, resized and recompressed for the web"; the Moon "tiles stitched, greyscale, resized and recompressed
for the web"; the stars "packed into a compact binary list for the web". `docs/ASSETS.md` carries the same, and
`credits.test.ts` and the interact check fail when a credited work has no notice.

## 9. Deviations, things to know, open items

- **The first DRS rule was wrong** (section 5); the probe found it and it is fixed and tested. No documented decision changed.
- **A lazy stylesheet and a second Tailwind config** (`tailwind.gl.config.cjs`) were added, and the main config now excludes
  `src/gl/**`, because the Wave A utilities leaked 0.8 kB gzip into the main CSS. Without it the initial route would be about
  +4.6 kB over `main`, not +3.78.
- **A7 changes the default route's requests** (the injected `registerSW.js` script is gone; a lazy `workbox-window` chunk
  arrives after the load), which the brief names as the one exception. `regression.mjs` does not count total requests, only
  texture and star requests, so it does not see it.
- `src/lib/skyFraming.test.ts` has a 30 s timeout for the whole file: two of its M0 tests timed out at 5 s on a busy machine.
- The `SkyFrames` chips lost their `z-10` so that the open Menu covers them.
- `CLAUDE.md` still says Vitest covers only `src/lib/`; `src/gl/credits.test.ts` is now a test outside it. The brief says to
  change nothing else in that file, so this is mentioned and not fixed.
- On the headless desktop profile the page picks Cinematic and loads the untracked 4k maps if they are in `public/tex/4k/`;
  a phone gets Standard. Use `ignition-timing.mjs --q standard` to compare like with like on any machine.
- **Open:** real-phone frame rates (`m0-phone-test.md`); the Fast 4G levers in section 4 (hints for the lazy chunk and the
  manifest, an inlined manifest, an earlier Earth-map request), which touch the default route's HTML; a real cloud map; the
  NASA credit lines compared with each source page's own wording before `?gl=1` becomes the default (`ASSETS.md`).

## 10. Stills (gitignored, in `docs/capture/wave-a/` and `docs/capture/t6/`)

`menu-settings-*.png` and `menu-credits-*.png` at 1280x800, 390x844 and 320x568; `moon-phases.png` (the eight principal
phases, found with `SearchMoonPhase`); `tour-frames.png` (Float, Stand, Dial and back, from the compositor's frames);
`title-before-after.png` and `title-*.png` (320x568, 390x844, 430x932); the interact run's stills in `t6/`. Regenerate with
`node scripts/capture/wave-a.mjs`.

## 11. Commands

From `celestium-spa/`, with `vite preview` on 5199 (this branch) and 5198 (a build of `main`):

```
npm run lint && npm run test && npm run build
node scripts/capture/regression.mjs && node scripts/capture/fallback.mjs
node scripts/capture/interact.mjs && node scripts/capture/overlap.mjs
node scripts/perf/fps-probe.mjs --throttle 1,4 --secs 8
node scripts/perf/ignition-timing.mjs --q standard --runs 5 [--waterfall]
node scripts/perf/profile.mjs --throttle 4        # against a build made with --minify false
node scripts/pwa/repro.mjs build <rev> <dir> <title> ; node scripts/pwa/repro.mjs run <old-dir> <new-dir>
```
