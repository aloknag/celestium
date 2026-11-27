# Immersive Sky M0 (the spike) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (one worker, native, TDD for `src/lib/`). Steps use `- [ ]`.

**Goal:** Prove "Feel the Spin" behind `/?gl=1`: Earth, Sun, Moon, stars, ring, Float/Stand/Dial cameras and touch scrub on the GPU, measured against the §15 go/no-go.
**Architecture:** Canvas 2D stays first paint and permanent fallback. After first paint a lazy `import()` loads a raw WebGL2 renderer behind a `SkyRenderer {resize, draw(frame), dispose}` interface, fed by the *existing* model clock through new pure, unit-tested functions in `src/lib/`; a cross-dissolve reveals it; the DOM overlay is untouched.
**Tech stack:** TS strict, raw WebGL2 (no new runtime dependency), astronomy-engine (already in), KTX2/Basis textures from our own origin, Vitest, `playwright-core` (devDependency) for the probe.
**Spec:** `docs/prd/immersive-sky.md` §4, 6, 7, 8, 10, 12, 14, 15, Appendix A. Decisions D1, D2, D4, D6, D7 are fixed; D3 and D8 are out of scope.

## Global constraints (verbatim from the brief)
- No `gl` param ⇒ nothing changes (all 87 existing tests stay green). Initial-route JS ≤ **+5 kB gzip**; lazy chunk ≤ ~200 kB (three) / ≤ ~60 kB (OGL); first-view textures ≤ **2.5 MB** on the wire, full set ≤ 12 MB, VRAM ≤ ~**100 MiB**.
- Default tier p50 ≥ **55 fps**, p95 frame ≤ **25 ms**, floor 30 fps; M0 go = **≥ 45 fps median at Standard on a real mid-range phone**, ignition (intro) ≤ 3 s, complete ≤ 4 s.
- One light (the Sun), Moon:Earth = **0.273**, tilt **23.4°**, one combined post pass, no geolocation/analytics/third-party runtime requests. Masters gitignored; committed outputs ≤ **5 MB**; no CC BY-SA (D7).

## Review focus (failure modes the spec implies; each has a test or probe check)
1. No WebGL2 / software GL / context lost twice / < 20 fps for 5 s ⇒ permanent Canvas 2D, zero console errors (probe forces each).
2. `prefers-reduced-motion`: no intro, sway or trails; scrub still works.
3. Scrub of days then release, or a backgrounded tab (huge dt): the clock always returns to NOW, never NaN (`skyScrub.test.ts`).
4. Dates beyond `EQUINOX_TABLE` and year 2100: every orientation function finite (`skyGl.test.ts`).
5. Resize, DPR change, 320×568, landscape phone, `localStorage` blocked, 4k set absent (falls back to 2k), GPU lacks ASTC/BC7 (transcode to RGBA32).

## Options and evidence (gzip -9 of an esbuild stub that imports what we would use; `libsize` scratch)
| Option | Lazy JS | Verdict |
| :-- | --: | :-- |
| three 0.187 (0.170) incl. KTX2Loader | **157.2 kB** (143.4) | ≈ today's whole main chunk (175.6 kB); saves boilerplate we mostly replace anyway |
| OGL 1.0.11 (Renderer, Mesh, Program, Sphere, RenderTarget, Post) | **18.8 kB** | saves ~300 lines of helpers; no KTX2, no DRS, post chain we would rewrite |
| regl 2.1.1 | **40.7 kB** | functional style fights compressed upload and DRS |
| **Raw WebGL2 (chosen)** | est. 30-45 kB incl. shaders (**measured after build**) | ~10 draw calls with bespoke shaders; every option needs our own transcoder worker, bloom and DRS |
Any option also pays the **Basis transcoder**, fetched from our origin: 14.8 kB js + **241.7 kB wasm gzip** (brotli 13.4 + 198.8). KTX2 therefore adds ~256 kB on the wire; at 2k the VRAM saving is small (RGBA8+mips ≈ 11 MiB per map), so KTX2 mostly pays at 4k. M0 ships KTX2 as specified and reports sizes so the owner can choose WebP for the 2k tier. The `SkyRenderer` interface keeps OGL a drop-in later.

## Design decisions that need no further input
- **Frame:** one camera orbits Earth at (yaw, pitch); `Float` frame = ecliptic-inertial, `Stand` frame = Earth-fixed (user's meridian faces camera). Switch = slerp of the two camera directions + ups over ~1.2 s, so no angle wrapping. Pitch 90° (Dial) ⇒ 60° default ⇒ 20° (Cosmos), idle sway ±3° at 0.05 Hz.
- **Framing** reuses `dialLayout(w,h)`: ring radius `rz` px at `(cx,cy)`; the ring's projected ellipse never exceeds the dial circle, so the overlay contract and the central-60 % rule hold. Earth/ring = 1:4.2 desktop, 1:3.3 phone (≥ 22 % / ≥ 30 %).
- **Scrub** adds an offset to the existing `modelMs` inside `SkyScene` (momentum 0.9/frame, critically damped return in ~900 ms, clamp ±3 days); overlay shows the existing amber SIMULATED badge. MONTH/YEAR keep the existing "frozen wheel" semantics (Earth spin pinned).
- **Light:** one `uSunDir` (unit, from `GeoVector(Sun)`, ecliptic-of-date); Moon lit by it plus earthshine ∝ (1+cos elong)/2; Earth-fixed to scene matrix from `SiderealTime` + true obliquity; Moon from `Libration`; Milky Way/stars via `Rotation_EQJ_ECT` so they share the Sun's frame.
- **Post:** scene → RGB10_A2 target at `renderScale·DPR` → ¼-res bright pass + 2 separable blurs → ONE composite (bloom, vignette, faint grain, dither). Lite skips the blur (analytic Sun glow only).
- **Tiers** Lite (2k, no blur, DPR ≤ 1, merged clouds), Standard (2k, ¼-res bloom, DPR ≤ 1.5, cloud shell), Cinematic (4k if present, DPR ≤ 2). Auto-pick from cores/memory/DPR/coarse pointer/renderer string; `?q=` overrides; DRS targets p50 ≤ 18 ms, steps 0.1, floor 0.5.

## Tasks (each ends green: `npm run lint && npm run test && npm run build`; small conventional commits)
- [ ] **T1 Pure model (tests first)** `src/lib/skyGl.ts`: `earthOrientation`, `sunDirection`, `moonState` (position, libration matrix, earthshine), `galacticToScene`, `MOON_EARTH_RATIO`. Tests: axis ≈ obliquity (23.44° at 2026) from the ecliptic pole; one sidereal day (86164.0905 s) ⇒ 360°±0.01°; sub-solar point (dec, RA−GAST) maps onto the Sun vector < 0.01°; sub-Earth libration point maps onto Moon→Earth < 1e-6 rad; galactic centre (RA 266.405°, Dec −28.936°) lands within 0.05° of ecliptic (266.84°, −5.61°) + precession; finite for 1999, 2031, 2100.
- [ ] **T2 Pure controllers** `skyCamera.ts` (orbit, Float⇄Stand blend, framing), `skyScrub.ts` (momentum, snap-back, clamp), `skyQuality.ts` (tier pick, DRS, 5 s/20 fps watchdog), `skyIntro.ts` (≤ 3 s timeline, skip, reduced), `perfStats.ts` (p50/p95), `glParams.ts` (`gl, q, frame, pitch, lat, lon, t, perf, intro`). Tests per module incl. skip mid-intro and reduced-motion final frame.
- [ ] **T3 Assets (WebP first, then bake-off)** `scripts/assets/{fetch,build,bakeoff}.mjs` + `docs/ASSETS.md`: fetch masters (gitignored `assets-src/`, SVS retried), resize with sharp, write WebP 2k/4k; bake-off per map and tier = WebP vs KTX2 ETC1S vs UASTC+zstd (bytes on the wire, decode+upload ms, VRAM, error on a crop). Commit the winning format only (2k set if ≤ 5 MB).
- [ ] **T4 Renderer core** `src/gl/core/*` (≤ ~600 lines: context + loss, programs, textures, FBOs) + `src/gl/scene/*`: Earth (one impostor pass: day, night lights, clouds with parallax, atmosphere, smooth AA limb), Moon (libration, earthshine), Sun glow, BSC5P stars + Milky Way, ecliptic + Moon rings (screen-space hairlines, 13 IAU sectors, DOM labels), HDR target (R11F_G11F_B10F, RGB10_A2 fallback), bloom + ONE composite, `handedness: physical|mirror`, minimal `glLoader` so the DOM overlay sits over the scene.
- [ ] **Gate 2 (look-dev, static)**: stills at DPR 2 (1280x800, 390x844): Float 60°, Stand, Dial, Float `mirror`, plus crops (terminator, Moon, Sun on ring). Wait for the coordinator.
- [ ] **T5 Transcoder worker** only if the bake-off shows KTX2 wins in the tier it serves.
- [ ] **T6 Interaction** drag Earth/inner disc = scrub, drag empty = tilt, frame toggle, ignition + first-visit flag, reduced motion.
- [ ] **T7 Glue + fallback** transition (dip, not cross-dissolve), fallback chain, `?perf=1` overlay with copy-JSON, initial-route delta check.
- [ ] **T8 Probe + docs** `scripts/perf/fps-probe.mjs` (Edge via `playwright-core`; 3 viewports x 3 tiers x CPU 1/4/6x), `docs/perf/m0-results.md` (+ go/no-go), `docs/perf/m0-phone-test.md`, capture (8-frame scrub sheets, intro frames) under gitignored `docs/capture/`.

## Gate 1 amendments (coordinator, 2026-11-27)
A1 keep `src/gl/core` ≤ ~600 lines, report the MEASURED chunk. A2 WebP/JPEG path first; transcoder only if KTX2 wins its tier; the 2.5 MB first-view budget counts everything on the critical path. A3 north-side camera for all frames; `handedness: 'physical' | 'mirror'` (default physical) as an x-flip in the projection plus winding, DOM labels never mirrored; roll Dial and Stand so the user's meridian is at the TOP (noon up); 2D landing unchanged; 2D to 3D uses a dip (ring, bodies, labels fade in ≤ 400 ms while the 2D stars stay, then ignite), also on returning visits. A4 Gate 2 after T4 (above). A5 sources approved (Moon Trek, BSC5P, ESO CC BY 4.0, clouds from NASA cloud fraction + noise, else flagged procedural); 30-minute time-box per source. A6 gl-only astronomy-engine imports live in the lazy chunk; show the cause if the initial route grows > 5 kB. A7 R7 accepted; R8 replaced by the roll in A3.

## Float vs Stand test (D1)
Same scene, one variable (frame blend). `?frame=float|stand|dial&t=<ISO>` renders deterministically. Evidence: (a) **clock legibility**: 8-frame, 3 h-step contact sheets per frame mode and the on-screen separation of "you" pin from the Sun line vs time of day; (b) **aliveness**: mean per-pixel change between frames (sharp raw diff) at idle, in DAY mode and during scrub; (c) my verdict with reasons. Hypothesis: Stand reads better as a clock (a hand sweeping a fixed dial), Float feels more alive (the planet visibly turns). The five-person test stays with the owner (script in `m0-phone-test.md`).

## Risks and assumptions (I proceed on these unless told otherwise)
| # | Risk / assumption | Mitigation |
| :-- | :-- | :-- |
| R1 | Real-phone fps is unmeasurable here; headless Edge on this laptop (Iris Xe, 4 cores) is directional only | tiers, DRS, 5 s fallback; owner phone test is the go/no-go |
| R2 | **Handedness (H1, approved A):** the 2D dial mirrors the sky (east right, Sun clockwise). A physical 3D camera above the ecliptic shows the true Earth (north up, spinning counter-clockwise) but east on the **left** | recommend north-side camera for all frames; the 2D convention cannot hold in 3D without viewing from below (hides Paris). One-line camera flip if you disagree |
| R3 | NASA SVS `/vis/` files return **403** from this machine (curl and Edge), so Deep Star Map and CGI Moon Kit are unreachable here | Moon from NASA Moon Trek WAC tiles, stars from BSC5P (HEASARC), Milky Way from ESO pano (CC BY 4.0, credit mandatory); fetch script retries SVS; ledger flags it |
| R4 | No NASA cloud composite found; Gaia licence terms unverified | clouds baked from NASA monthly cloud fraction + noise, flagged; no Gaia assets used |
| R5 | Transcoder ≈ 256 kB gz; UASTC may bust 2.5 MB first view | measure; offer WebP for 2k; ETC1S where quality allows |
| R6 | Extra astronomy-engine exports used by the lazy chunk land in the *main* chunk | measure initial-route delta; keep gl-only calls minimal |
| R7 | Pin is Paris (D4) but the DOM clock is device-civil time, so they disagree off-Paris | document; M1 approximate location |
| R8 | ~~Dial meridian at the bottom~~ replaced by A3: Dial and Stand roll so the meridian is at the top | camera azimuth = user's longitude + 180° (far side up) |
