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
| **Raw WebGL2 (chosen)** | **24.2 kB gzip measured** (65.7 kB raw): the whole lazy chunk, shaders, framing solver, picking, input and perf included | ~10 draw calls with bespoke shaders; every option needs our own bloom and DRS (and a transcoder if KTX2) |
Any option also pays the **Basis transcoder**, fetched from our origin: 14.8 kB js + **241.7 kB wasm gzip** (brotli 13.4 + 198.8). KTX2 therefore adds ~256 kB on the wire; at 2k the VRAM saving is small (RGBA8+mips ≈ 11 MiB per map), so KTX2 mostly pays at 4k. **Outcome of the bake-off: WebP wins at both tiers and the transcoder was dropped (T5).** 2k Earth day: WebP q90 332 kB at 35.5 dB, ETC1S 261 kB at 28.2 dB, UASTC+zstd+RDO 1,829 kB at 39.8 dB; 4k: WebP q90 993 kB at 38.7 dB, ETC1S 923 kB at 30.6 dB, UASTC 6,757 kB at 41.0 dB; 4k Moon UASTC 8.7 MB. KTX2 only saves VRAM (4k Earth RGBA8 42.7 MiB against UASTC 10.7 MiB; at 2k about 10.7 MiB a map, 31 MiB for the set), WebP is 4 to 10 times smaller on the wire at comparable error, and the transcoder would cost 256 kB. The `SkyRenderer` interface keeps OGL a drop-in later.

## Design decisions that need no further input
- **Frame:** one camera orbits Earth at (yaw, pitch); `Float` frame = ecliptic-inertial, `Stand` frame = Earth-fixed (user's meridian faces camera). Switch = slerp of the two camera directions + ups over ~1.2 s, so no angle wrapping. Pitch: 31° at rest (the composition is fitted for 33°, the top of the sway), 60° mid, 90° Dial, 18° Cosmos; idle sway ±2° at 0.05 Hz.
- **Framing** (T4b, `skyFraming.ts`, closed form): the Earth is the hero, ring radius 3.2 Earth radii on desktop (2.6 phone, 2.8 short window), solved for the largest Earth whose ring and labels clear the overlay rectangles (`skyOverlayModel.ts`, checked against the real DOM by `scripts/capture/overlap.mjs`). The Earth keeps one size in every pose; where an Earth-fixed camera tips the ring into the text or off the screen, the hairline fades (`skyMask.ts`), labels hide and the Sun's glow dims.
- **Scrub** adds an offset to the existing `modelMs` inside `SkyScene` (momentum 0.9/frame, critically damped return in ~900 ms, clamp ±3 days); overlay shows the existing amber SIMULATED badge. MONTH/YEAR keep the existing "frozen wheel" semantics (Earth spin pinned).
- **Light:** one `uSunDir` (unit, from `GeoVector(Sun)`, ecliptic-of-date); Moon lit by it plus earthshine ∝ (1+cos elong)/2; Earth-fixed to scene matrix from `SiderealTime` + true obliquity; Moon from `Libration`; Milky Way/stars via `Rotation_EQJ_ECT` so they share the Sun's frame.
- **Post:** scene → RGB10_A2 target at `renderScale·DPR` → ¼-res bright pass + 2 separable blurs → ONE composite (bloom, vignette, faint grain, dither). Lite skips the blur (analytic Sun glow only).
- **Tiers** Lite (2k, no blur, DPR ≤ 1, merged clouds), Standard (2k, ¼-res bloom, DPR ≤ 1.5, cloud shell), Cinematic (4k if present, DPR ≤ 2). Auto-pick from cores/memory/DPR/coarse pointer/renderer string; `?q=` overrides; DRS targets p50 ≤ 18 ms, steps 0.1, floor 0.5.

## Tasks (each ends green: `npm run lint && npm run test && npm run build`; small conventional commits)
- [x] **T1 Pure model (tests first)** `src/lib/skyGl.ts`: `earthOrientation`, `sunDirection`, `moonState` (position, libration matrix, earthshine), `galacticToScene`, `MOON_EARTH_RATIO`. Tests: axis ≈ obliquity (23.44° at 2026) from the ecliptic pole; one sidereal day (86164.0905 s) ⇒ 360°±0.01°; sub-solar point (dec, RA−GAST) maps onto the Sun vector < 0.01°; sub-Earth libration point maps onto Moon→Earth < 1e-6 rad; galactic centre (RA 266.405°, Dec −28.936°) lands within 0.05° of ecliptic (266.84°, −5.61°) + precession; finite for 1999, 2031, 2100.
- [x] **T2 Pure controllers** `skyCamera.ts` (orbit, Float⇄Stand blend, framing), `skyScrub.ts` (momentum, snap-back, clamp), `skyQuality.ts` (tier pick, DRS, 5 s/20 fps watchdog), `skyIntro.ts` (≤ 3 s timeline, skip, reduced), `perfStats.ts` (p50/p95), `glParams.ts` (`gl, q, frame, pitch, lat, lon, t, perf, intro`). Tests per module incl. skip mid-intro and reduced-motion final frame.
- [x] **T3 Assets (WebP first, then bake-off)** `scripts/assets/{fetch,build,bakeoff}.mjs` + `docs/ASSETS.md`: fetch masters (gitignored `assets-src/`, SVS retried), resize with sharp, write WebP 2k/4k; bake-off per map and tier = WebP vs KTX2 ETC1S vs UASTC+zstd (bytes on the wire, decode+upload ms, VRAM, error on a crop). Commit the winning format only (2k set if ≤ 5 MB).
- [x] **T4 Renderer core** `src/gl/core/*` (≤ ~600 lines: context + loss, programs, textures, FBOs) + `src/gl/scene/*`: Earth (one impostor pass: day, night lights, clouds with parallax, atmosphere, smooth AA limb), Moon (libration, earthshine), Sun glow, BSC5P stars + Milky Way, ecliptic + Moon rings (screen-space hairlines, 13 IAU sectors, DOM labels), HDR target (R11F_G11F_B10F, RGB10_A2 fallback), bloom + ONE composite, `handedness: physical|mirror`, minimal `glLoader` so the DOM overlay sits over the scene.
- [x] **Gate 2 (look-dev, static)**: stills at DPR 2 (1280x800, 390x844): Float 60°, Stand, Dial, Float `mirror`, plus crops (terminator, Moon, Sun on ring). Wait for the coordinator.
- [x] **T5 Transcoder worker**: dropped (agreed at Gate 2): the bake-off shows WebP wins at both tiers.
- [x] **T4b Hero composition** (Gate 2 required changes C1 to C6 and the review notes N1 to N4 below).
- [x] **T6 Interaction** drag Earth/inner disc = scrub, drag empty = tilt, frame toggle, ignition + first-visit flag, reduced motion.
- [x] **T7 Glue + fallback** transition (dip, not cross-dissolve), fallback chain, `?perf=1` overlay with copy-JSON, initial-route delta check.
- [x] **T8 Probe + docs** `scripts/perf/fps-probe.mjs` (Edge via `playwright-core`; 3 viewports x 3 tiers x CPU 1/4/6x), `docs/perf/m0-results.md` (+ go/no-go), `docs/perf/m0-phone-test.md`, capture (8-frame scrub sheets, intro frames) under gitignored `docs/capture/`.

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

## Gate 2 amendments (coordinator, 2026-11-28)
- **Stand camera:** below about 75° of tilt the Stand camera is **near** (the user's own side) and that is the default Stand; the Dial (noon at the top) is the far side; the azimuth swing between about 90° and 75° is a single eased orbit of 1.1 s (measured 180° to 0.5° in 1.18 s, no step above 28° per 110 ms).
- **Default pose:** Float and Stand sit at an elevation of about 33° (ring aspect about 0.55): 31° at rest plus 2° of sway, fitted for the top of the sway. 60° is the mid tilt, 90° the Dial, about 18° Cosmos. The heading stays Sun-tied (Earth at least 55 % lit, the Sun on screen).
- **Moon phase vs sentence (accepted):** the camera sits on the Sun's side, so the Moon it sees is nearly full whatever the phase from Earth; the sentence says the Earth-view phase. **M1 adds an Earth-view phase glyph to the Moon label.** (It also means earthshine only shows from a night-side camera: the earthshine crop is taken in Stand at the user's midnight.)
- **C1 to C6 (T4b):** hero scale (desktop ring 79 to 86 % of the width, Earth 22 to 26 %; phone Earth 48 to 50 %, ring cropped, Moon ring at most 81 % of the half width; landscape phone Earth 42 % of the height), labels 14 px off the ring along its normal and dimmed on the far arc, adaptive tick thinning, Milky Way 2k band-masked plus decorative faint stars, soft Sun core and warm glow, readable earthshine, narrow saturated twilight with reddened (not beige) clouds, heading chosen for the Milky Way behind the Earth (72 % of the year within 12° of the galactic plane on 1280x800).
- **Housekeeping:** the winning 2k texture set and both star files are committed (1.0 MB, `docs/ASSETS.md`); masters and the 4k tier are gitignored; captures stay in the ignored `docs/capture/`; `?cap=1` hides the SIMULATED badge on deterministic `?t=` captures.

## T4b review notes (coordinator, non-blocking) and what was done
- **N1 (high): Stand pumped.** The framing followed the camera's real tilt, so the Earth swung from small to large over the day in Stand. Now the Earth has **one size in every pose** (the Float framing for the current tilt), and the ring wobble is handled by masking: the hairline fades within 12 px of the screen edge and near the overlay text, labels hide within 12 px of the edge, the Sun's glow dims over text. `overlap.mjs` checks the margin to the screen edge as well; `docs/capture/sheets/stand-24h.png` is the constant-size proof.
- **N2 (medium): stair-stepped hairline.** Edge-on ticks smeared into steps along a grazing ring and the Moon's hard intersection with the Earth's limb stepped: ticks now fade when their projected length collapses, and the farther of Earth and Moon is drawn first so the nearer one's anti-aliased edge blends over it. The hairline itself already used analytic distance coverage.
- **N3 (low): empty sky.** 36,000 decorative faint stars (288 kB, flagged decorative in the ledger) at a visible dim level; `?faint=0` shows the sky without them; the catalogue's brightness is untouched.
- **N4 (observation): Moon as a hat.** Limb darkening on the Moon plus the far-first draw order separate the two bodies.

## Measured at the end of M0
- Initial route (no `gl`): main chunk 175.59 to 178.74 kB gzip (**+3.15**), CSS 6.04 to 6.61 kB (**+0.57**): +3.7 kB, inside the +5 kB budget. Lazy GPU chunk **24.24 kB gzip** (65.7 kB raw). The service worker precaches the lazy chunk (7 entries, 616.3 KiB against 6 and 540.9 KiB); textures and star files are not precached.
- First-view data (2k set, Standard): about 1.2 MB (Earth 332 kB, lights 33, clouds 99, Moon 133, Milky Way 38, stars 73, faint stars 288, chunk 24). Full committed set 1.0 MB.
