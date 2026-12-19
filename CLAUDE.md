# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What Celestium is

Celestium is a "Planetary Operating System" — a clock/calendar replacement that
expresses time as **astronomical coordinates** instead of Gregorian labels. Rather
than "what time is it?" it answers "where are we?" (Earth's orbital + rotational
position). The conceptual spec lives in `philosophy.md`, `calendar.md`, and
`README.md`; read these before touching domain logic, because the UI is a direct
rendering of that spec.

The product is three pages: `/` the sky itself (the Living Sky; with the GPU sky,
five views of it), `/cosmos` the instrument that reads it as coordinates, `/help`
the manifesto. The redone versions (GPU sky, Instrument, restyled Manifesto) are
the default since 2026-12-05; `?gl=0` gives the Canvas 2D sky and the flat instrument.

### The "God String" — the core coordinate vector

Everything the app computes rolls up into one string assembled in
`useCelestium.ts`:

```
Σ :: Ω . α . λ | ρ        e.g.  175k :: 358° . 283 . 15 | 166.250°
```

| Symbol | Name | Source | Meaning |
| :-- | :-- | :-- | :-- |
| Σ Aeon | `AEON` | constant in `lib/astronomy.ts` (`"175k"`) | Precession cycles since Moon formation. Static. |
| Ω Epoch | `EPOCH` | constant in `lib/astronomy.ts` (`"358°"`) | Axial precession angle. Static. |
| α Solar Arc | `useSolar()` | days since last equinox → 0–360° | Replaces month/day. |
| λ Lunar Phase | `useLunar()` | SunCalc illumination → integer `00`–`29` | Moon phase index. |
| ρ Rotation | `useRotation()` | fraction of day → 0–360° | Replaces clock time. |

Aeon and Epoch are hard-coded constants by design (deep-time values that don't
change at human timescales). Only α, λ, ρ are computed live.

## Architecture & data flow

- `App.tsx` is a thin React Router shell: `/` → `Landing` (the Living Sky),
  `/cosmos` → `Dashboard` (the original HUD), `/help` → `Help`, `*` → redirect home: those two routes apply only while
  `GPU_BY_DEFAULT` is false, so today they are dead code (even `?gl=0` gets the new pages). On the new pages (`newPages()` in
  `lib/glParams.ts`: `?gl=1`, or every visit once the switch is on), `/` and `/cosmos` are one page (the landing, with
  the Instrument over its sky) and `/help` is the restyled Manifesto: see The Instrument and The switch below.
- **`useCelestium()` (`src/hooks/useCelestium.ts`) is the orchestrator.** It
  composes the per-quantity hooks, wires geolocation into rotation, owns the
  ISO⇄TRUE_SOLAR mode toggle, and builds `godString` / `fullString`. Start here
  when tracing any displayed value.
- Per-quantity hooks each own their own `setInterval`/`requestAnimationFrame`
  loop and astronomy math:
  - `useSolar()` — Luxon + `EQUINOX_TABLE` (`lib/astronomy.ts`); 1s tick.
  - `useRotation()` — STANDARD = wall-clock fraction of day; TRUE_SOLAR = SunCalc
    `solarNoon` for the user's lat/lon mapped so 180° = local zenith; rAF loop.
  - `useLunar()` — SunCalc moon illumination → 0–29 index; 60s tick.
  - `useConstellation(arc)` — pure function mapping arc° to IAU constellation
    boundaries (13 sectors, **includes Ophiuchus**; not zodiac signs).
  - `useCosmicEvent(lat, lon)` — uses `astronomy-engine` (separate from SunCalc)
    to find the next notable event (eclipse/solstice/equinox/super-/micromoon).
- **State is intentionally minimal.** The Zustand store (`src/store/store.ts`)
  holds only `mode` (`STANDARD | TRUE_SOLAR`) and `focusedSector` (which part of
  the God String the user has highlighted). Everything else is derived in hooks.
- Presentation, original HUD (unrouted since the switch; kept for reference and as the fallback if the switch goes off):
  `pages/Dashboard.tsx` composes it; `components/HUD/` (`Visualizer.tsx` = SVG ring + star map, `SidePanel.tsx`,
  `RightPanel.tsx`); `components/common/SlotCounter.tsx` = animated digit roller. The live pages are in `src/gl/`.
- **Living Sky landing (`/`)** is a geocentric model of the sky (spec:
  `docs/prd/living-sky.md`, plan: `docs/plans/living-sky-landing.md`). It
  deliberately does **not** use `useCelestium()` — that stack is wall-clock-only
  (can't time-warp), re-renders at 60 Hz and can trigger a geolocation prompt.
  Instead: `lib/sky.ts` (pure Sun/Moon/constellation/frame math on
  `astronomy-engine`), `lib/skyClock.ts` (model clock, DAY/MONTH/YEAR rates),
  `lib/starfield.ts` (seeded, prefix-stable stars), `lib/skyLayout.ts` (dial placement), `lib/skyFormat.ts` (readout
  formatting), `components/Sky/` (`drawSky.ts` canvas renderer, `SkyScene.tsx` rAF
  loop, `SkyOverlay.tsx` + `SkyMenu.tsx` DOM readout/controls/menu) and `pages/Landing.tsx`. Styling
  uses the `night-*` / `font-sky-*` Tailwind tokens; `html[data-theme="sky"]`
  switches off the HUD-only grain, scanlines and header flicker. The landing never
  reads `EQUINOX_TABLE`. Its Sun is the true ecliptic longitude, whereas the HUD's
  α is the 1°/day calendar arc, so the two can name different constellations for up
  to ~a week late in the year. Orientation: east is on the right (`screenAngle` in
  `lib/sky.ts`), so the daily wheel turns anticlockwise while the Sun and Moon drift
  clockwise, like the HUD ring. From 768 px the readout sits top-left and the rhythm
  controls bottom-right; phones and windows under 480 px tall hide the controls (and
  the sentence below 480 px). `lib/skyLayout.ts` (`SPEC`, `STRIP`) must match the
  overlay's CSS: change one, change the other.

## GPU landing (`/`, `src/gl/`)

A raw-WebGL2 version of the Living Sky (spec `docs/prd/immersive-sky.md`, plan `docs/plans/immersive-sky.md`,
waves `docs/roadmap.md`, numbers `docs/perf/`). The default since 2026-12-05 (the switch below); the Canvas 2D
landing above is `?gl=0`, the first paint, and the fallback where WebGL2 cannot run.

- **URL switches** (read only when the GPU sky is on: `gl=1`, or no `gl=0` once the switch is on; parsed in
  `lib/glParams.ts`): `q=lite|standard|cinematic`,
  `frame=float|stand|dial|mysky|system` (pins the view, turns the auto tour off), `pitch=18..90`, `lat`/`lon` (the "you" pin, no
  geolocation prompt), `t=` (freeze model time), `cap=1` (with `t=`: no SIMULATED badge, for stills), `intro=0|1`,
  `hand=mirror|physical`, `tour=0|1`, `tourMs=idle,dwell`, `stand=near|far`, `faint=0`, `grid=1`, `perf=1`,
  `wallpaper=1` (with `every=`, `views=`, `safe=top,right,bottom,left`; see Wallpaper mode).
- **Where things live.** Pure, tested model: `src/lib/sky*.ts` (camera, framing, heading, layout, scrub, time keys, tour,
  Moon glyph, `skyQuality.ts` = dynamic resolution + fps watchdog; the five planets: `skyPlanets.ts` = ephemeris,
  `skyPlanetLook.ts` = size, colour, name priority, highlight, `skyWanderers.ts` = the Menu rows' words,
  `skyEdgeMarkers.ts` = where the name of a planet beyond the screen edge stands: a phone crops the ring) plus `lib/glParams.ts`, `lib/glSettings.ts` (Menu
  settings, remembered in localStorage, the URL wins). GL code: `src/gl/` (`renderer.ts` orchestrates, `scene.ts` draws,
  `core/` thin GL wrappers, `labels.ts`, `planets.ts` (per-frame planet data, `shaders/planets.ts`), `keys.ts`, `input.ts`, `perf.ts`, `menu.tsx` +
  `credits.ts` = the Menu section with the Wanderers, `gl.css`). All of it is one lazy chunk (`import('../gl')`). Canvas 2D paints first and is the permanent fallback
  (no WebGL2, context lost twice, or under 20 fps for 5 s).
- **My Sky** (the fourth chip): the sky from the pin along the ecliptic. Pure: `lib/skyHorizon.ts` (east, north and up from
  the scene's Earth orientation, the Moon's parallax; tested against the library's horizon functions) and `lib/skyMySky.ts`
  (look, field of view, daylight, words, rise times). GL: `gl/mysky.ts` (per-frame screen data), `shaders/atmosphere.ts` (air
  and ground drawn over everything). Drag the sky to look (Shift + arrows), the ground to turn time (the way the sky moves:
  the sign flips south of the equator). The Menu's "Use my location" is the only geolocation call, kept in memory. The auto
  tour never goes there; the move in and out is a ~1 s dip (instant under reduced motion). The Mirrored setting does not apply.
- **System** (the fifth chip, or a tap on the Sun; a tap on the Earth comes back): the same sky from the Sun. Pure:
  `lib/skySystem.ts` (heliocentric positions from `HelioVector`, the log squeeze of distances, orbits from real positions,
  the sight line, the fit, the words). GL: `gl/system.ts` (one frame, interpolated from the live Earth view by the move's
  progress, so the same bodies travel; orbits sampled in idle moments once the sky is up), orbits and sight lines through
  the hairline program. While the move runs, the names step back (their DOM writes cost frames on a phone).
  A planet's sight line goes straight to it and then bends to the ring at the ephemeris longitude (squeezed distances would
  otherwise land it in the wrong constellation), and the words say so. Drag the Earth along its orbit (months; arrows a day),
  elsewhere to tilt and turn. The auto tour never goes there; instant under reduced motion; Mirrored does not apply.
- **Wallpaper mode** (`?wallpaper=1`; numbers `docs/perf/wallpaper-results.md`). No controls, links, hints or input (the
  page is `inert`; the renderer attaches no pointer or key), real time, no ignition or tour, 30 fps
  (`lib/skyPacer.ts` in `SkyScene`; `stepDrs` knows the cap), and the views take turns (`lib/skyShuffle.ts`). Its code is
  a chunk of its own (`gl/wallpaper.ts`, loaded only with the flag); the renderer and the Instrument get what they need
  from it (`lib/wallpaperKit.ts`), so keep wallpaper imports out of them. Every screen: the page is a stage scaled from a
  1080 px short side (`lib/wallpaperStage.ts`; measure with `offsetWidth`, convert DOM rects by the scale), drawn within
  2560x1440 pixels; `lib/wallpaperLayout.ts` is the one layout of its words and safe areas, used by the DOM and, via
  `setWallpaperOverlay`, by the framing model. `viewport-fit=cover` and `public/wallpaper.webmanifest` only in this mode.
  With no Menu, `gl/wallpaperCredit.ts` credits the pictures. Days of running: after the 20 fps watchdog it tries the GPU
  sky again (5 min, doubling to an hour; `lib/wallpaperRetry.ts`, `gl/wallpaperAgain.ts`), so a disposed renderer must
  free every GPU object; every 3 h it asks the service worker for a new version and reloads on any takeover
  (`gl/wallpaperLayer.tsx`; registerSW alone goes deaf after an install that failed). Proof: `interact.mjs --only
  wallpaper,retry`, `overlap.mjs --wallpaper`, `scripts/perf/soak.mjs`, `scripts/pwa/repro.mjs stay`.
- **The switch.** `GPU_BY_DEFAULT` in `lib/glDefault.ts` is the one place that decides whether the new pages are the
  default; it is `true`. On: `/`, `/cosmos` and `/help` need no flag; `?gl=0` gives the Canvas 2D landing and the flat
  instrument; the router's navigation setting follows; Rollup drops the old pages from the main chunk; and
  `vite.config.ts` adds `vite-plugins/gpuPreload.ts`, a head script that preloads the GPU chunk and fetches the texture
  manifest and Earth map early (`ask()` in `gl/assets.ts` takes them). Keep those two as `fetch()`: Chrome rejects a
  `fetch()` that joins a script-added `<link rel=preload>` still downloading. Off, nothing changes. Test the on state with
  `src/gl/switch.test.ts` and `scripts/capture/switch.mjs` (against a built copy; the script's header says how);
  the numbers for turning it on are in `docs/perf/wave-f-results.md`.
- **Guardrails.** Budgets since the switch (measured against `main` before it): first view of `/` in JS plus CSS at most
  +35 kB gzip (29.2 at the switch), first view transfer at most 1.5 MB (1.23), ignition on Fast 4G within 2 s
  (1.5 to 1.6). New code goes in the lazy chunk or a GL-only `lib/` module, and Tailwind classes under `src/gl/**` in the lazy sheet `gl.css` (scoped under `.gl-root`, its own
  `tailwind.gl.config.cjs`; the main config excludes `src/gl/**`). No new runtime dependency, no third-party request,
  no binary asset without asking first. `astronomy-engine` is one module shared with the HUD: an export only the GL path calls
  still lands in the main chunk (`Illumination` alone cost +0.7 kB gzip), so check the build and port a small formula into a
  GL-only `lib/` module (tested against the library) instead. Honour `prefers-reduced-motion`. Prefer Menu and keyboard to new chrome.
- **Layout contract.** `lib/skyLayout.ts` (`SPEC`, `STRIP`), `lib/skyOverlayModel.ts` and the overlay CSS
  (`SkyOverlay.tsx`, `SkyMenu.tsx`, the chips in `SkyFrames.tsx`) change together, as do `mySkyNoteRect` and `.sky-note` in
  `gl/gl.css`; `node scripts/capture/overlap.mjs` must report 0 overlaps.
- **Assets and credits.** Every file in `public/tex/manifest.json` needs a credit in `src/gl/credits.ts` (a test fails
  without one) and a row in `docs/ASSETS.md`.
- **Proof**, from `celestium-spa/`, against `npm run build` + `vite preview` (not the dev server), 5199 this branch and
  5198 a build of `main`: `scripts/capture/regression.mjs`, `fallback.mjs`, `interact.mjs [--only name]`, `overlap.mjs`,
  `scripts/perf/fps-probe.mjs` (`--query`, `--hold`, `--click` for other views and moves), `scripts/perf/morph-fps.mjs`
  (the System move's frame rate), `scripts/perf/ignition-timing.mjs`; stills `scripts/capture/wave-a.mjs` to `wave-d.mjs`; the PWA reload
  repro `scripts/pwa/repro.mjs`; the switch `scripts/capture/switch.mjs`. `regression.mjs` holds the normal pages to a
  build of `origin/main` (5198; its header says how): a branch that means to change them will fail it.

## The Instrument (`/cosmos`, `src/gl/instrument/`)

The redone HUD (spec `docs/prd/instrument.md`, numbers `docs/perf/wave-e-results.md`). The default since the switch;
the old HUD pages (`pages/Dashboard.tsx`, `components/HUD/`) are no longer routed and can be deleted. Its numbers are the old page's, from the same hooks (`useCelestium`, composed as
before): pinned in `hooks.golden.json`, which `hooks.golden.test.ts` checks the hooks against and `interact.mjs --only
instrument` the page (over the sky and the flat dial).

- **One page with the landing.** `App.tsx` puts `/` and `/cosmos` under a layout route that renders `Landing`; the scene
  survives the move and only the layer changes (`Landing`'s `instrument` prop, a `SceneLink` to the renderer). On
  `/cosmos` the sky shows now: no scrub, `?t=`, 2D canvas or overlay snapshots (`SkyScene`'s `instrument`).
- **The stage** (`gl/stage.ts`, `renderer.setStage`): the camera moves to look straight down on the ecliptic, vernal
  equinox at the top, counter-clockwise (Mirrored: clockwise), the ring laid on the flat dial's ring; calendar arc, VE SS
  AE WS, the gap by the Sun, NULL and the countdown in the Null Interval, no planets, no Sun-sector highlight on the ring
  (it reads as an arc there), no ignition, time keys and tour off; the layer's `[data-clear]` blocks are what
  the ring and names give way to. Leaving restores the view left (My Sky's look and System's tilt too).
- **The flat dial** (`FlatDial.tsx`) shows while the GPU sky loads and when it cannot run (no WebGL2, context lost twice,
  under 20 fps), with the same orientation and numbers and no 2D sky behind it.
- **Layout.** Wide (from 1024 × 600): three columns. Landscape and smaller: dial beside the sections. Otherwise the dial is
  fixed on top and the sections scroll under it. The coordinate line is one line from 320 px.
- **ρ** changes several times a second: only the coordinate line and the dial's hand re-render with it; the panels are
  memoized on plain values (keep it that way). The line rolls its digits with CSS (`Rolling.tsx`), not `SlotCounter`:
  keep per-frame JavaScript off a page that lies over the sky (it cost 15 fps on a throttled phone). ρ's third decimal
  snaps (`snap={1}`): rolling, it was always caught mid-roll and read as a damaged glyph.
- **Motion** is CSS here (`ignite()` in `style.ts`, the keyframes in `gl.css`), not Framer Motion: Framer's work made the
  entry frames long.
- **Navigation.** With the GPU sky on, the router renders navigations at once (`App.tsx`, `unstable_useTransitions={false}`) and
  the layer loads without `lazy()`: a transition or a Suspense retry is time-sliced under the GPU sky and took half a
  second. The landing's Menu fetches the layer's chunk when opened (`gl/menu.tsx`).
- **Look.** Night palette, `font-sky-*`, hairlines; no `celestium-*`, glow, grain or scanline (checked). The sky's Credits
  stay in the Menu whenever its pictures show. Styles come from the lazy `gl.css`.

## Critical domain rules (don't "fix" these — they are the spec)

- **Null Interval.** `useSolar()` treats `daysElapsed > 360` as `isNull = true`,
  sets `arc = null`, and emits a countdown to the next equinox. The orbit is
  ~365.24 days but the year is a perfect 360° cycle; the ~5 remainder days are
  deliberately "Null" time (UI turns red, arc reads `NULL`). This is the
  intended calibration period, not a bug.
- **TRUE_SOLAR safety eject.** If the user denies geolocation, `useCelestium()`
  reverts `mode` to `STANDARD` automatically.
- **Static constants.** Don't compute `AEON`/`EPOCH`; they are intentional
  literals in `lib/astronomy.ts`.
- **`EQUINOX_TABLE` covers 2024 to 2041** (rows from 2029 generated by `scripts/equinox-table.mjs`, every row tested
  against `astronomy-engine`). The last row is only ever "next", so 2041 closes 2040; past it the arc math breaks: extend
  the table when needed.
- **Two astronomy libraries coexist by purpose:** `suncalc` for fast
  sun/moon position (rotation, lunar phase) and `astronomy-engine` for precise
  event search (`useCosmicEvent`). Match the existing usage rather than
  consolidating.

## Commands

All commands run from `celestium-spa/` (the actual app; repo root holds only the
spec markdown).

```bash
npm ci          # install (package-lock.json is committed)
npm run dev      # Vite dev server (may pick 5174+ if 5173 busy — use printed URL)
npm run build    # tsc -b (typecheck) THEN vite build
npm run lint      # eslint . over **/*.{ts,tsx}
npm run test      # Vitest: pure functions in src/lib/*.test.ts and src/gl/**/*.test.ts (the old HUD's values are pinned in
                  # src/gl/instrument/hooks.golden.json)
npm run preview   # serve the production build
```

Vitest covers the pure functions in `src/lib/` (sky math, model clock,
starfield, formatting) and in `src/gl/` `credits.test.ts` (every shipped asset has a credit) and `planets.test.ts` (where a planet is on the screen and when its name can show). UI verification is done with Playwright MCP smoke tests
against a running dev server (see checklist below).

## Working conventions (from .github/copilot-instructions.md)

- **Do NOT auto-start the dev server** unless verification requires it. The repo
  convention is to let the user start `npm run dev` and provide the URL.
- For a feature/fix: branch, implement minimally + spec-driven, then run in
  order: `npm run lint` → `npm run test` → `npm run build` → Playwright MCP smoke
  tests.
- TypeScript is `strict` with `noUnusedLocals`/`noUnusedParameters` — keep types
  tight and don't leave unused exports (the build will fail).
- Styling is Tailwind-first using the Celestium palette tokens from
  `tailwind.config.cjs`: `bg-celestium-bg`, `text-celestium-text`,
  `text-celestium-dim`, `text-celestium-accent`, `text-celestium-null`. Reuse the
  `.glow-text` utility in `src/index.css`.
- Animation outside `src/gl/` is Framer Motion only — match existing patterns in
  `components/common/SlotCounter.tsx` and `components/HUD/*`; don't add other
  animation libs. The redone pages under `src/gl/` (the live Instrument and Manifesto) animate
  with CSS (see The Instrument).
- The original HUD's Visualizer (unrouted) is SVG; keep geometry math inside the component and pass
  primitive props (`solarArc`, `rotation`, `lunarPhase`, `isNull`).
- PWA is configured via `vite-plugin-pwa` in `vite.config.ts` (manifest +
  autoUpdate); change icons/manifest there.

### Playwright MCP smoke-test checklist

After UI changes, verify the relevant subset:
1. Instrument (`/cosmos`) renders, no console errors, coordinate line and dial visible.
2. God String legible (AEON/EPOCH/ARC/PHASE/ROTATION + punctuation).
3. Civil ⇄ TRUE SOLAR toggle updates the observer panel without crashing.
4. Civil uninitialized state: Latitude/Longitude labels readable, values show placeholder.
5. Geolocation flow: status text changes when location requested.
6. Dial ring + constellations stay visible when not focused.
7. Responsive: desktop (e.g. 1280×800) doesn't overflow vertically.
8. Typography: sans labels, mono numbers, no font-flash layout break.
9. Landing (`/` GPU sky; `/?gl=0` Canvas 2D): canvas renders, NOW/DAY/MONTH/YEAR controls work (from 768 px;
   hidden on phones), Menu opens and closes, no console
   errors, no HUD scanlines/grain, no overlap between overlay blocks at 320×568, and
   the ring clears the text at 1280×800 with the longest sentence (Sun, Moon and
   overhead all in Sagittarius, e.g. 2027-01-06 11:00 local).

## Tech stack

React 19 + TypeScript + Vite 7, Tailwind 3, Zustand 5, React Router 7,
Framer Motion, Luxon (time math), SunCalc + astronomy-engine (astronomy), raw
WebGL2 (GPU sky, no 3D library), Vitest. PWA via vite-plugin-pwa. Deployed on
Vercel (`vercel.json`).
