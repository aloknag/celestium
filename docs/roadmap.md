# Celestium roadmap: the immersive sky

Last updated 2026-12-05. This page is the index of what comes next and what has been decided. The intent brief ([`prd/immersive-sky.md`](prd/immersive-sky.md)) says why; each wave's own plan says how. Change this file in the same commit that changes scope or closes a wave.

## Where we are

- **M0 is built and has been tried.** The GPU landing lives behind `?gl=1` on draft PR [#11](https://github.com/aloknag/celestium/pull/11) (`feat/immersive-webgl`): Float, Stand and Dial views; drag the Earth to turn time (it eases back to now when released); an ignition intro; quality tiers with dynamic resolution; a watchdog and a fallback chain to the Canvas 2D landing. Without the flag nothing changes. Evidence: [`perf/m0-results.md`](perf/m0-results.md).
- **First reaction (owner, desktop and phone, 2026-11-28): impressed.** Loved the three views and time travel with the snap-back to now; liked the mirrored Earth (`?gl=1&hand=mirror`) too.
- **Wave A is done and verified** (2026-11-28, [`perf/wave-a-results.md`](perf/wave-a-results.md)): the review blockers are fixed and the first quick wins are in, all on PR #11. **Not mergeable yet:** the real-phone frame-rate gate is unmeasured, the NASA credit lines still need checking against their source pages, and the owner decisions below are open.
- **Wave B is built and verified** (2026-12-04, [`perf/wave-b-results.md`](perf/wave-b-results.md)): Mercury to Saturn on the ring with a Wanderers list in the Menu, on PR #11 as commits, behind `?gl=1` like everything else. Cost: the initial route is +0.03 kB (the planet code is in the lazy chunk and GL-only `lib/` modules), the lazy chunk +5.7 kB gzip, and `draw()` +0.2 ms at 390×844 under 4x CPU throttle.
- **Wave C is built and verified** (2026-12-04, [`perf/wave-c-results.md`](perf/wave-c-results.md)): My Sky, the ecliptic from where you stand, a fourth view behind `?gl=1`. Cost: the initial route +0.1 kB (the fourth chip), the lazy chunk +6.0 kB gzip, and `draw()` within 0.2 ms of Wave B in every still view at 390×844 under 4x CPU throttle (My Sky itself costs less than Float; while time turns it costs 1.5 ms more than Float turning).
- **Wave D is built and verified** (2026-12-04, [`perf/wave-d-results.md`](perf/wave-d-results.md)): System, the same sky seen from the Sun, a fifth view behind `?gl=1`. Cost: the initial route +0.06 kB (the fifth chip), the lazy chunk +5.6 kB gzip; no view costs more per frame than in Wave C and the 1.5 s move runs at about 37 fps at 390×844 under 4x CPU throttle.
- **Wave E is built and verified** (2026-12-04, [`perf/wave-e-results.md`](perf/wave-e-results.md)): the Instrument (`/cosmos?gl=1`) and the Manifesto in the look of the immersive sky, over the same scene as the landing; the numbers are the old page's. Cost: the initial route +0.73 kB (0.16 of it the equinox rows; 4.75 of the 5 used), the lazy chunk +3.0 kB gzip; `draw()` on `/` unchanged and `/cosmos` +0.4 ms over Wave D's Dial; the move in runs at a median 34 fps, answering the tap in about 160 ms (4× CPU). A real phone is still open.
- **Wave F, part 1 is built** (2026-12-05, [`perf/wave-f-results.md`](perf/wave-f-results.md)): the polish, the credit lines, the docs, the social preview, and the switch that makes the GPU sky the default, **off**. With it on, the first view of `/` is 1.23 MB and the ignition on Fast 4G starts about 0.7 s sooner. Off, the initial route is +4.74 kB over `main`. Part 2 waits for the owner.
- **2026-11-29, owner decision: one PR for everything.** PR #11 carries the whole change to the Celestium experience: planets, My Sky, System, a redone Instrument page (`/cosmos`) in the new look, and the GPU landing as the default at the end. The real-phone test is skipped for now; it returns as a gate before the default flips.
- **2026-12-05: shipped.** The owner asked to make what we have live: the new experience is the default on `main` (`?gl=0` gives the 2D sky and the flat instrument). The real-phone gate was not measured and stays open.

## Waves

| Wave | Goal | Size | Lands as | State |
| :-- | :-- | :-- | :-- | :-- |
| **A** | Make M0 shippable: the review blockers plus three quick wins | S-M | commits on PR #11 | done |
| **B** | Planets on the ring: Mercury, Venus, Mars, Jupiter, Saturn | M | commits on PR #11 | done |
| **C** | My Sky: the ecliptic from where you stand | L | commits on PR #11 | done |
| **D** | System: a Sun-centred view, one gesture from the Earth-centred one | L | commits on PR #11 | done |
| **E** | Instrument: the `/cosmos` page redone in the look of the immersive landing | L | commits on PR #11 | done |
| **F** | Flip and finish: the GPU landing becomes the default, budgets re-baselined, docs | M | commits on PR #11 | done: shipped 2026-12-05 |

**Why this order.** A comes first because every later wave inherits its performance, credit and input fixes. The planets come next because they are the cheapest new thing people can *see*, and they force the ephemeris layer (pure, tested `lib/` functions: ecliptic longitude, distance, altitude and azimuth, heliocentric position) that My Sky and System are both projections of: build it once, in B. My Sky and System are the big bets, so they go on a stable base, one at a time, each behind the flag. The Instrument comes after the scene is complete because it reuses its parts, but its brief is written while B is built so the owner can steer early. The flip is last: it changes every visitor's first load, so it carries the phone gate and the budget re-baseline. If frame rate or bundle size ever blocks a wave, the budgets win, not the wave.

## Wave A: make M0 shippable

Blockers and review items:

- [x] **Credits in the app.** A Credits section in the Menu, shown with the GPU landing: ESO / S. Brunier (Milky Way panorama, CC BY 4.0, mandatory), NASA (Earth and Moon imagery), NASA HEASARC (Bright Star Catalog), and a note that the clouds are procedural. Wording from [`ASSETS.md`](ASSETS.md); the initial route stays within budget.
- [x] **Ignition starts when the Earth and stars are in**, not on a timer (about 4 s today).
- [x] **Dynamic resolution tells CPU from GPU.** It lowers pixels on frame time alone, which is wrong when JavaScript is the bottleneck.
- [x] **Main-thread diet,** measured before and after with the fps probe under 4x CPU throttle.
- [x] **Keyboard and pause** (brief section 8): left and right turn time, N snaps back to now, Space pauses on the current moment, M opens the Menu; every control focusable and named.
- [x] **Phone title card** centred and balanced from 320 px up.
- [x] **PWA reload fix,** in its own commit so it can also ship to `main`: returning visitors see the old app for one visit after every deploy.
- [x] **`CLAUDE.md`** describes the GPU landing (files, flag, guardrails, layout contract).

Quick wins from the owner's try-out:

- [x] **Auto-tour.** When nobody is touching it, the view moves Float, Stand, Dial and loops; any input stops it; a Menu switch; off under reduced motion.
- [x] **Mirror becomes a Menu setting** (Earth: Physical or Mirrored). `?hand=mirror` still sets the starting value.
- [x] **Moon phase glyph** on the Moon label, drawn as seen from the Earth, so the label and the sentence agree whatever the camera angle.

Done when lint, tests and build pass, the proof scripts below pass (or move only where the report explains it), the budgets hold, and the default route is unchanged.

Follow-up from Wave A: on Fast 4G the ignition still starts about 2.3 s after navigation at the Standard tier, mostly a serial chain (page code, the lazy chunk, the manifest, the Earth map). The levers (a preload hint for the chunk and the manifest, an earlier Earth-map request) change the default route's HTML, so they wait for the decision to flip `?gl=1` to the default.

## Wave B: planets

Mercury, Venus, Mars, Jupiter and Saturn on the ring at their true ecliptic longitude (the same convention as the Sun and Moon), labelled in the existing style, with size and glow from apparent magnitude. For each: its constellation, distance (AU and light-minutes), angle from the Sun (morning or evening sky) and a retrograde cue. A "Wanderers" list in the readout answers "where are they relative to Earth?". Positions from `astronomy-engine`; the maths is pure and unit-tested in `lib/`. The owner named Mars, Venus and Jupiter; the other two cost nothing extra.

Built and verified 2026-12-04, evidence in [`perf/wave-b-results.md`](perf/wave-b-results.md):

- [x] **The ephemeris layer** (`lib/skyPlanets.ts`, pure and tested against independent routes): longitude and latitude, distance, magnitude, angle from the Sun, morning or evening, retrograde, constellation (the same 13 sectors).
- [x] **Drawing:** the five on the ring at their true longitude, size and glow from magnitude, a name just inside the ring, the dimmer of two close planets gives way, a planet in the Sun's glow leaves its name out.
- [x] **Wanderers in the Menu:** five rows that follow the instant on screen; choosing one rings that planet for a few seconds and brightens its name.
- [x] **Edge markers:** every planet beyond the screen (a phone crops the ring at the sides, in every view) has its name at that edge with an arrow, clear of the text and the other names; no planet name is ever drawn over another.
- [ ] Tap a planet on the sky to highlight it: not built (the renderer picks no bodies on a tap today, so it is not the cheap extension the plan allowed for).

Not in B: orbit diagrams (Wave D), moons, parallax, Uranus and Neptune.

## Wave C: My Sky

A new view: you stand at your pin with the horizon and a compass around you, the ecliptic arcing overhead with the 13 constellation sectors, and the Sun, Moon and planets at their real altitude and azimuth now. Drag to look around; the time scrub still works, so you can watch the Sun set and the Moon rise. Location is the default pin with no prompt; precise location only on an explicit tap (D4).

- [x] **The horizon frame** at the pin (`lib/skyHorizon.ts`), tested against `astronomy-engine`'s own horizon coordinates.
- [x] **The view:** a fourth chip and `?frame=mysky`; ground, horizon glow and compass; the stars and Milky Way turned to your horizon, the sky brightening with the Sun; the ecliptic and its 13 names; the Sun, the phased Moon and the planets (below the horizon: said in the Menu, with a rise time); drag the sky to look, the ground to turn time; a one second move there.
- [x] **Location:** the default pin without a prompt; "Use my location" asks only when tapped and is not stored (D4).
- [x] **The flaky edge overlap** found while verifying Wave B, fixed.

Not in C: a first-person AR planetarium (gyro, point-the-phone), a deep-sky catalogue, satellites.

## Wave D: System

A new view: the camera pulls back from the Earth to above the ecliptic with the Sun at the centre: the Earth's orbit, the Earth with the Moon, the other planets on their orbits (heliocentric positions from `astronomy-engine`), and the zodiac ring as the far backdrop. Radii are compressed and labelled as not to scale. The time scrub drives it, and YEAR is its natural rate. The Earth-centred view stays home: the clock asks "where are we?" from the Earth, and System is where you go to see why.

- [x] **Positions from the Sun** (`lib/skySystem.ts`, tested): the Earth opposite the Sun, geocentric longitudes rebuilt within 0.05°, orbits that close, the order of distances kept by the squeeze, the line of sight swinging back around Mars's opposition.
- [x] **The view:** a fifth chip, `?frame=system`, a tap on the Sun; orbits from real positions; the Earth with its Moon; the zodiac backdrop; the Sun's line to its constellation and a chosen planet's line (bending, with the words saying why); drag the Earth along its orbit; a 1.5 s move in which every body travels.

Not in D: an accurate-scale solar system, asteroids, comets, Uranus and Neptune.

## Wave E: Instrument

The `/cosmos` page (Dashboard, Visualizer, SidePanel, RightPanel, the God String) redone in the look of the immersive landing: the night palette and sky fonts, hairline instruments, cinematic restraint, the same motion language. The domain stays exactly as `CLAUDE.md` specifies it (the God String, the Null Interval, TRUE_SOLAR with its safety eject, the static constants, `EQUINOX_TABLE`): the redo changes how it looks and is composed, not what it means. Intent brief with the owner's approved decisions (2026-12-04): [`prd/instrument.md`](prd/instrument.md): one world (the Dial view of the same scene, with the restyled flat dial as the fallback), quiet copy, both the calendar arc and the true Sun, the Manifesto restyled, and the equinox table extended to 2040.

Behind `?gl=1`, like the other waves; results in [`perf/wave-e-results.md`](perf/wave-e-results.md).

- [x] **The Instrument restyled** (E1): the coordinate line with a card per symbol, the calendar arc and the true Sun with the gap in degrees, sector, observer, next event, Moon and tides, the Null Interval, phone layout, the Menu with Sky, Instrument and Manifesto. Every value pinned against the old hooks and compared page against page; without `?gl=1` the old pages, unchanged.
- [x] **One world** (E2): `/` and `/cosmos` keep one scene; the camera moves to a top-down dial (equinox at the top, running as the Earth setting says) and back; the restyled flat dial while it loads and where it cannot run.
- [x] **The Manifesto** in the new look (E3), words unchanged.
- [x] **`EQUINOX_TABLE` through 2040** (a 2041 row closes it), tested against `astronomy-engine`. Until now the HUD would have stopped counting on 20 March 2028.

## Wave F: flip and finish

The GPU landing becomes the default (the Canvas 2D landing stays as the fallback and the Lite path, and a URL switch keeps it reachable); the first-load and initial-route budgets are re-baselined for the new default; the Fast 4G ignition levers from Wave A go in (preload hints, an earlier Earth-map request); analytics (D8) if the owner wants them; README and `CLAUDE.md` say what Celestium is now; the real-phone gate passes; PR #11 leaves draft.

Part 1, done 2026-12-05 ([`perf/wave-f-results.md`](perf/wave-f-results.md)):

- [x] **ρ's third decimal snaps**; the Instrument's first frame is lighter; planet names are measured once.
- [x] **The switch** (`src/lib/glDefault.ts`), off, with the preload hints and early requests behind it, and the numbers for the new budgets.
- [x] **Credit lines** checked against their source pages; **README**, **`CLAUDE.md`** and the **social preview** show the product as it is.

Part 2, shipped 2026-12-05 (the owner asked to make what we have live):

- [x] The switch is on (Float view, physical Earth, no analytics), the budgets are set (`CLAUDE.md`), PR #11 merged.

After launch:

- [ ] The real-phone frame rate (still unmeasured: `?perf=1&frame=float&q=standard`).
- [ ] The manifesto pass discussed after launch review: the home page leads with a clock and a civil date, not the coordinate.
- [ ] Delete the unrouted old HUD code (`pages/Dashboard.tsx`, `components/HUD/`, the `celestium-*` styles).
- [ ] On phones a planet's name can sit over the Moon's disc.
- [ ] A new baseline for `regression.mjs`, which compared the default routes with `main` from before the switch.

## Later (unscheduled)

From the brief (section 15): touch-time polish, trails and tails, coordinate-line hotspots, the Motion ledger, a return-visit summary, sound and **Ambient mode** (a fullscreen clock you leave on) [M2]; Companions, Moments and deep links [M3]; the shared sky, timed for the total solar eclipse of 2 August 2027 [M4]; cosmic zoom, live clouds, the ISS [M5]. New ideas: point-the-phone-at-the-sky as an extension of My Sky, if the first-person non-goal is ever lifted; eclipse and event markers (the HUD already finds them with `useCosmicEvent`).

## Decisions

**Made**

- Raw WebGL2 in a lazy chunk, no library; Canvas 2D stays the first paint, the loading state and the permanent fallback.
- Fidelity (D2): cinematic restraint, photographic bodies with a hairline instrument skin.
- Location (D4): the default pin (Paris), no prompt unless asked. Time-warp on phones (D6): direct manipulation. Licences (D7): NASA and ESO (CC BY 4.0), no CC BY-SA (Gaia). All built; the in-app credits are owed (Wave A).
- 2026-11-28, owner request: planets, My Sky and a Sun-centred view are wanted. The brief's non-goals are amended to match (section 17); a first-person AR planetarium stays a non-goal.
- Mirrored Earth becomes a setting. The default stays physical until the owner says otherwise.
- 2026-11-29, owner request: one PR for everything (see Pull requests), the Instrument page is redone to match the new look, and the real-phone test is skipped for now.
- 2026-12-04, Instrument (Wave E, decisions E-D1 to E-D5): approved as in [`prd/instrument.md`](prd/instrument.md); showing both suns also settles what the Solar Arc means (D3).

**Open (owner)**

- Default orientation: physical or mirrored (both liked).
- Default view (D1): Float or Stand. The five-person script is in [`perf/m0-phone-test.md`](perf/m0-phone-test.md); the owner's own pick counts too.
- Analytics (D8).
- Real-phone frame rate: open the preview with `&perf=1` on a phone and note the model and the fps ("copy JSON"). The gate is at least 45 fps median at Standard.
- When `?gl=1` becomes the default: Wave F, once the phone gate passes (skipped for now, it returns before the flip). The credits, the PWA reload fix and Wave A are already in.
## Owner ideas, 2026-11-28

| Idea | Verdict | Where |
| :-- | :-- | :-- |
| Cycle through the three views when idle, and loop | Yes, small | Wave A |
| Planets (Mars, Venus, Jupiter): where are they relative to Earth | Yes, next | Wave B |
| A click from Earth-centred to Sun-centred | Yes, as its own view, after the planets | Wave D |
| "My Sky": what you would see looking up right now | Yes, scoped as the ecliptic from where you stand | Wave C |
| Mirrored Earth is cool too | Keep both, as a Menu setting | Wave A |

## Owner ideas, 2026-11-29

| Idea | Verdict | Where |
| :-- | :-- | :-- |
| One PR that completely changes the Celestium experience | Yes: PR #11 carries every wave as commits, each verified before it is pushed | Pull requests |
| Redo the old Instrument page so it matches the new look | Yes, once the scene is complete; brief first | Wave E |
| Skip the phone test for now | Done; it becomes a gate before the default flips | Wave F |

## Proof and budgets

From `celestium-spa/`, against production builds served with `vite preview` (not the dev server: React's dev runtime distorts frame times). Port 5199 serves this branch and 5198 a build of `main`, for the default-route comparison; the header of each script says what it needs.

| Check | Command |
| :-- | :-- |
| Lint, tests, types and build | `npm run lint`, `npm run test`, `npm run build` |
| Default route equals `main` | `node scripts/capture/regression.mjs` (compare counts and DOM; sub-pixel star noise is expected) |
| No WebGL2, context lost twice | `node scripts/capture/fallback.mjs` |
| Pointer, keyboard, chips, reduced motion | `node scripts/capture/interact.mjs` |
| Overlaps and edge margins in every frame and viewport | `node scripts/capture/overlap.mjs` |
| Frame-rate regression meter (not a phone) | `node scripts/perf/fps-probe.mjs --throttle 1,4 --secs 8` |
| A deploy shows on the first visit | `node scripts/pwa/repro.mjs` (build two versions, then run; its header says how) |
| A real phone | [`perf/m0-phone-test.md`](perf/m0-phone-test.md) |

Budgets (brief section 14): the initial route at most +5 kB gzip over `main` (M0: +3.5); the first view at most 2.5 MB (M0: about 1.2); at least 45 fps median at Standard on a mid-range phone; no new runtime dependency; no third-party requests; reduced motion honoured; nothing changes without `?gl=1` until the owner flips the default. Every shipped asset needs a row in [`ASSETS.md`](ASSETS.md) and, where the licence asks, an in-app credit.

## Pull requests

One PR, as the owner asked on 2026-11-29: PR #11 (`feat/immersive-webgl`) carries every wave, so the whole change to the Celestium experience lands together. Each wave is a run of commits, verified with the proof scripts above and then pushed, so the owner can try it on the preview as it grows; the PR stays a draft until Wave F. Waves touch different files as far as possible (the scene and the Menu are shared), so a wave that stalls can be dropped without unpicking the others. Screenshots live on a parentless `pr-*-screenshots` branch, never in the feature branch; the PR body is rewritten after each wave (REST PATCH, absolute links).
