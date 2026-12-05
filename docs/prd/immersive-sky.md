# PRD — Celestium "Feel the Spin": the immersive landing

> Status: **Intent brief, draft for owner review** · Owner: @aloknag · Branch: `feat/immersive-webgl` · Date: 2026-11-27
> Amends [`living-sky.md`](living-sky.md): non-goal **N4** (no WebGL/3D) and **§10** (no new animation/3D libraries) are reversed for the landing.
> Working title is the manifesto line: *"Time is not ticking. The world is turning. Feel the spin."* (`calendar.md`, ρ).

---

## 1. Intent

Make the Celestium landing the most convincing and beautiful clock ever built: **a clock whose face is the real universe.**
Within seconds a first-time visitor should *feel* the Earth turning under them, the Moon circling, the Sun walking through the constellations, each at its true rate, and feel that other people are under the same sky. The numbers are the footnote; the sky is the clock.

Why now: the Living Sky (PRs #9, #10) proved the model in Canvas 2D. It is accurate and calm, but schematic: the Earth is a 16 px disc, bodies are flat dots, nothing is lit, nothing has depth, and the only thing to touch is four buttons. GPU graphics turn the diagram into a place.

## 2. Positioning

- **Line:** *The only clock made of the real sky.* Sub-line: *Feel the spin.*
- **Ancestor:** Prague's Orloj (1410), a geocentric astronomical clock with the Sun and Moon on the zodiac ring. Celestium is the Orloj rebuilt from the actual sky, in your pocket.
- **Against the field:** sky apps (Stellarium, SkySafari, Star Walk, Sky Guide) show *what is up*, first-person. Moon apps sell widgets and alerts. Celestium shows **where you are** and makes you feel it. We do not build another planetarium.
- **Closest benchmark:** Apple's Astronomy watch face (live Earth with your location and clouds; turn the Crown to travel in time; tap to snap back to now). It proves time-travel-by-touch is beloved. We add the coordinate language (`Σ :: Ω . α . λ | ρ`), the geocentric dial, shared sky and a calm instrument aesthetic.

## 3. Who it is for, and the jobs

| Segment | Job to be done |
| :-- | :-- |
| Curious newcomer | "In five seconds make me feel where I am in the universe; let me play with time." |
| Daily glancer | "Tell me the time precisely and calmly. The clock never lies." |
| Sky follower | "Tell me when something is worth looking up for." |
| Far-from-family | "Show me their sun: is it night where they are? Don't let me text at 3 am." |

## 4. Principles

1. **Real, not decorative.** Every moving thing is true: positions from astronomy-engine, true axial tilt, true Sun vector, correct phases. Compression is allowed only in *distances* and is disclosed (Moon:Earth size stays true at 0.273; the Sun is a light and a glyph, not to scale).
2. **Felt before read.** Light, position and motion carry the time first; numerals second, but numerals are on screen from the first frame.
3. **Touchable time.** Grab the sky and time turns, with momentum. Let go and it eases back to NOW. A clock must never stay wrong.
4. **Instrument over cosmos.** Photographic bodies under a hairline instrument skin (rings, ticks, mono numerals). Cinematic *restraint* (living-sky PRD §8), never a neon HUD.
5. **Alive at every scale of attention.** Micro-motion at idle, big motion on touch, deep information on tap.
6. **Quiet and kind.** No prompts on the landing (geolocation, notifications), no sound without a tap, `prefers-reduced-motion` honoured, graceful on a five-year-old phone. DOM stays the source of truth for all text.
7. **Personal first, then shared.** My sunset, my people, then everyone. Opt-in and private by default.

## 5. The experience, second by second

| When | What happens |
| :-- | :-- |
| 0 ms | Time, ρ and date are real DOM text; the current Canvas 2D sky is on screen. **Never blank.** |
| 0.5–3 s | The GPU scene *ignites* behind and cross-dissolves in: the Sun blooms on the ring; the ring draws itself and the 13 constellations name themselves; the Moon slides into place; stars and the Milky Way fade up; the Earth emerges from the dark, its **night-side city lights switching on**, the atmosphere breathing. First visit only, any input skips it, reduced motion jumps to the final frame. A title card, *"We do not watch the clock. We watch the sky."*, rides the first visit. |
| ~4 s | The last decimal of ρ is ticking: that is the planet turning. The camera breathes. A hint appears, *"Drag to turn time"*, and the Earth nudges 6°. |
| 10–20 s | First scrub: the terminator sweeps their own city, the lights flick on, the Moon arcs overhead, trails lengthen. They let go; everything eases back to now. **This is the jaw-drop moment** (and the share moment). |
| tap | Tap the Moon: phase, age, rise/set, next full. Tap ρ: *"You are being carried east at 1,100 km/h by Earth's spin."* |
| ~1 min | "Add someone": an ember appears on the dark side of the Earth. *"02:30 there. Asleep."* |
| return visit | No intro. *"Since you were last here (3 days): the Moon moved 40°; the Sun left Libra for Scorpius."* |

## 6. The clock *is* the universe: how time is drawn

| Quantity | Drawn as | How you read it |
| :-- | :-- | :-- |
| **Time of day (ρ)** | The Earth's rotation. A "you" pin and the day/night terminator against the Sun line. A hairline rim ring: 360 ticks (1° = 4 min), 24 hour marks. | Pin angle from the Sun. **The last decimal of ρ ticks = the spin.** Seconds: one slow sweep of light around the rim per minute, a glide, never a tick. |
| **Season** | Real axial tilt (23.4°) and the sub-solar latitude: polar day and night appear on their own. | Free realism, no UI. |
| **Date (α)** | The Sun on the ecliptic ring among the 13 IAU constellations (Ophiuchus included). | Sector ignites; the sentence names it. |
| **Month (λ)** | The Moon on its own ring, lit by the real Sun vector, with earthshine. | Phase is geometry, not an icon. |
| **Great Year (Ω)** | Celestial pole with Polaris and the faint precession circle, revealed on tap. | Tap Ω. |
| **Aeon (Σ)** | The Milky Way and deep backdrop, true galactic orientation. | Tap Σ: "175,000 precession cycles since the Moon formed." |
| **Wanderers** | Mercury–Saturn on the ring; conjunctions flagged. Retrograde visible when scrubbing. | Feature #1 from the product review. |
| **History and forecast** | Faint 24 h tails behind the Sun and Moon, dotted 24 h ahead. | Motion is tangible even in a still frame. |

**Frames of reference** (this is itself a delight): *Float* (default) is inertial: stars fixed, **the Earth visibly spins** at the sidereal rate, the Sun and Moon sit on stable rings. *Stand* is Earth-fixed: your city stays put and the whole sky wheels around you (the approved Living Sky frame, east on the right). The camera glides between them. Same clock, two truths: "is the Earth turning or the sky?" *Dial* (tilt to top-down) is the flat clock face for precise reading and is today's 2D dial.
Design trap, found in review: a pole-sitter camera hides the southern hemisphere and sits equatorial users on the limb. Do not make it the only view.

## 7. Composition, camera and placement

**Hero = an armillary.** A large photographic Earth at the centre; the ecliptic as a luminous elliptical hoop (13 sectors, hairline ticks) seen at about 60° pitch; a smaller Moon ring; the Sun as bloom on the hoop; the Milky Way band behind. This composition says "clock" and "universe" at once, is the Orloj's lineage, and fits landscape (the ring is wide and short) and portrait (the ring may crop at the sides).
Rules: Earth ≥ 22 % of the ring's visible span on desktop, ≥ 30 % on phones. Idle sway ±3°. **Drag empty space to tilt: the flat clock (Dial, 90°) unfolds into the cosmos (≈ 20°).** Distances compressed, sizes true where it matters.

**Layer stack (back to front):** L0 deep sky (catalogue stars + Milky Way) → L1 ring and constellation ticks → L2 bodies (Sun, Moon, planets) → L3 Earth (atmosphere, clouds, night lights) → L4 trails and glints → L5 DOM overlay (readout, sentence, menu, rail, cards) → L6 one combined post pass (bloom, vignette, faint grain).

```
Desktop 1280x800
+------------------------------------------------------+
|(1) CELESTIUM: LIVE SKY                      (6) Menu |
|(2) 11:00:00 AM                                       |
|    ρ 165.250°        .  *  ring: 13 IAU sectors .    |
|    Wed, 6 Jan     .-"""""""""""""""""""""""-.       |
|                 .'  Sun(bloom)     Moon ring  '.     |
|                :        .-~~~~~~-.             :     |
|                :       /  EARTH   \  sanctuary:      |
|                :       \ (lights) /  3D only   :     |
|                 '.       '-~~~~-'            .'      |
|(3) 175k :: 358° . 283 . 15 | 165.250°   (7) cards    |
|(4)     Sun in Sagittarius · waning crescent Moon …   |
|(5) ◂──────── NOW ────────▸   DAY MONTH YEAR ⏸ 🔊     |
+------------------------------------------------------+
```

```
Phone 390x844 (the bottom half is the thumb zone)
+----------------------+
|  CELESTIUM   (6) Menu|
|     11:00:00 AM      |
|  ρ 165.250° · 6 Jan  |
|                      |
|      .-"""""-.       |
|    .'   ☉     '.     |
|   :   (EARTH)   :    |
|    '.    ◐    .'     |
|      '-.....-'       |
|                      |
| Sun in Sagittarius · |
| waning crescent …    |
| 175k::358°.283.15|166|
| ◂────── NOW ──────▸  |
+----------------------+
```
Zones: the centre 60 % × 60 % is a **sanctuary** (3D only, no UI). (1)(2) top-left, as today. (6) top-right. (3) coordinate line bottom-left, every symbol tappable. (4) the sky sentence bottom-centre. (5) a slim time rail with NOW notch, rate chips, pause, sound (desktop). (7) cards anchor to the tapped body on desktop and rise as a bottom sheet on phones. Companions (v1.5) live on the right edge. On phones the readout is centred at the top, Earth sits just above the thumb zone, and the sentence, coordinate line and time rail stack at the bottom (as in today's layout). The overlay layout contract (`lib/skyLayout.ts` SPEC/STRIP) is rewritten around safe-area rectangles for camera framing.

## 8. Interaction

| Gesture | Result |
| :-- | :-- |
| Drag on Earth or the inner disc | **Scrub time** with momentum; rate pill; amber `SIMULATED` badge. Release: ease back to NOW (~900 ms, critically damped). A pin button holds the simulated time. |
| Drag empty space | Orbit and tilt the camera (Dial ⇄ Cosmos). Double-tap resets. |
| Pinch / wheel | Dolly within Earth–Moon–Sun. Later: the scale ladder (Great Year, Aeon). |
| Tap a body, a ring sector or a symbol in the coordinate line | Card; the universe highlights its referent. |
| Long-press Earth | "Add someone here" (v1.5). |
| Keyboard | ←/→ scrub, N now, Space pause, M menu. Every hotspot is focusable and named. |
| Hover and gyro | Parallax ±3° (gyro on phones needs a permission tap on iOS; ask only after a first gesture). |

DAY/MONTH/YEAR were hidden on phones as an owner decision to save chrome. Direct manipulation makes time-travel available there with zero chrome: confirm **[D6]**.

## 9. Information

- **Tier 0 (always visible):** local time, ρ (3 decimals), date, the sky sentence (*"Sun in Sagittarius · waning crescent Moon in Capricornus · Aquarius overhead"*).
- **Tier 1 (on attention):** the coordinate line `175k :: 358° . 283 . 15 | 165.250°` as a legend: **every symbol is a place in the scene you can touch.** Body cards: Sun (constellation, rise/set, day length change), Moon (phase, illumination, age, rise/set, next full), Earth (your speed, solar noon vs civil noon), planets (M3). The Motion ledger (§10).
- **Tier 2 (menu):** the instrument (`/cosmos`), Manifesto, Float/Stand, Civil ⇄ True solar time (the Red Pill: "civil noon was 38 min before the Sun crossed your meridian"), quality, sound, motion, share.
- **Voice:** precise, quiet, numbers with units, no exclamation marks. *The Null Interval* stays a HUD and calendar convention unless **[D3]** says otherwise.

## 10. Felt motion (the heart of "they have to feel it")

Real-time motion is invisible (Earth: 0.25° per minute; Moon: 0.55° per hour). So we make it *felt* by other means:
1. **Touch it** (§8): scrub is the first and best way.
2. **Velocity made visible.** Persistent-buffer trails (fade the previous frame, redraw): the technique behind GPU wind maps, a million particles at 60 fps. Trails scale with time rate, like a long exposure.
3. **A ticking number.** ρ's third decimal changes about four times a second; that digit is the Earth turning.
4. **Motion ledger** (tap ρ / α / Σ): your speed from Earth's spin at your latitude (1,674 km/h × cos φ ≈ 1,100 km/h at 49° N), Earth around the Sun (~107,000 km/h), the Sun around the Galaxy (~830,000 km/h; verify constants), plus an odometer: *"since you opened this page the Earth has carried you 3,812 km along its orbit."*
5. **Micro-life at idle:** star twinkle in the shader, cloud drift, atmosphere shimmer, city-light flicker, camera breathing at 0.05 Hz.
6. **History and forecast tails** (§6) and the return-visit summary (§5).

## 11. Connection ("people can connect")

1. **Companions** (v1.5, local only): up to 5 people or places pinned on the Earth with local time and day/night; their city glows as an ember at night; shareable link. *Evidence:* world-clock apps live on "who is awake before I text" (day/night markers, "Grandma" as a zone name); none surfaced a globe view in our search.
2. **Moments** (v1.5): "Send this sky": still PNG plus a 5 s loop and a deep link (`?t=…&c=…`), with a per-link preview image. Fixes the stale OG image (still the HUD screenshot).
3. **Shared sky** (v2, opt-in): faint dots where others are looking, plus a live count, *"You and 1,204 others are watching this sky"*; **Look up now** prompts for events. Server rounds location to country or ≥ 2° cells, stores nothing, no IDs. Tech: a separate Cloudflare Worker with a Durable Object and WebSocket Hibernation (free plan since Apr 2025, 100k requests/day). **Launch anchor: the total solar eclipse of 2 Aug 2027** (southern Spain, Morocco, Egypt; ~8 months out).

## 12. Visual language

- **Colour and light:** keep the `night-*` tokens as the grade. Deep indigo to near-black; amber Sun; moonlight silver; warm city lights; Null red only for Null states. **One light: the Sun.** Bloom threshold so only the Sun, the lit limb and city lights glow; no lens-flare "stars".
- **Materials:** Earth with day albedo, night lights, a cloud layer with slight parallax, ocean sun-glint, an atmosphere rim (blue at the limb, amber at the terminator), real relief where cheap. Moon from a real texture, lit not painted.
- **Line and type:** hairline rules at 8–12 % white, amber when active. Mono tabular numerals, light and large; serif italic sentence; small-caps tracked mono labels.
- **Motion:** slow, breathing, tide-like (living-sky PRD §8); scrub inertia ≈ 0.9; settle ≈ 900 ms; intro ≤ 3 s.
- **References:** Orloj; Apple Astronomy face (receding digits, snap-back); earth.nullschool (motion made visible); NASA Blue/Black Marble (real imagery); Grand Seiko Spring Drive (the glide, not the tick).
- **Anti-references:** neon/cyberpunk HUD (we left it), "space screensaver" flares, cluttered planetarium UI, game HUDs.

## 13. Sound and haptics

Off by default; a visible **Sound** toggle (browsers block autoplay, and the site owns the enabling gesture: create or resume the `AudioContext` inside the click). Ambient bed whose pitch and filter follow scrub speed. No ticking. Optional soft tones at sunrise and sunset. Haptics (Android only) on hour boundaries while scrubbing.

## 14. Technology guidance (research-backed; the plan confirms)

- **Progressive enhancement is non-negotiable.** Canvas 2D stays the first paint, the fallback (no WebGL2, context loss, software GL, reduced motion) and the loading state. The GPU renderer is a lazy `import()` after first paint and cross-dissolves in. Detect with `failIfMajorPerformanceCaveat`; handle `webglcontextlost/restored`; fall back permanently after repeated loss or sustained slowness. A renderer interface (`resize`, `draw(frame)`, `dispose`) behind the existing pure sky model (`lib/sky.ts`, `SkyFrame`).
- **API:** WebGL2 baseline. WebGPU is optional later (about 76–83 % global coverage by source; Firefox Android and Linux gaps; spec still Candidate Recommendation).
- **Library (spike decides):** three.js ≈ 140–150 kB gzip (forum figure; tree-shaking helps little); OGL ≈ 13–15 kB gzip in an independent benchmark (its README says 24–29 kB minzipped); regl ≈ 36–42 kB gzip; raw WebGL2 0 kB plus our shader code. Today's main chunk is 175.6 kB gzip, so the library must live in the lazy chunk.
- **Textures and VRAM:** a 4096×2048 RGBA texture is 32 MiB (≈ 43 MiB with mips); 8192×4096 is 128 MiB (≈ 171 MiB), enough to crash low-end phones. PNG/JPEG decode to full size in VRAM; **KTX2 / Basis Universal** stays compressed (UASTC for colour, ETC1S for lights and clouds). Tiered sets (no 8k on phones), progressive low-to-high load, hashed immutable filenames, excluded from the PWA precache (runtime cache with a size cap).
- **Performance:** dynamic resolution scaling driven by measured frame time; **one** combined post pass (a native-Android port case study found post-processing at 51 % of GPU time, and merging bloom, grading and vignette into one shader cut GPU time by 68 %; it is not a WebGL benchmark); tiers *Lite / Standard / Cinematic*, auto-selected and user-overridable; a 30 fps "sustained" mode after thermal throttling; idle for 60 s drops to ambient. No authoritative mobile-WebGL bloom benchmark exists: **measure on real phones in M0.**
- **Our own numbers (headless Edge, directional):** Canvas 2D frame ≈ 3.8 ms at 1280×800; ~85 % is the ~400 star/haze dots; the gradient and labels are free; the live page ran ≈ 45 fps at 4× CPU throttle and ≈ 32 fps at 6× on a phone-sized viewport. A cached star layer rotated per frame holds ≈ 1 ms up to ~8k dots; one giant batched path collapses fps. Judge by fps, not JS time.
- **Data:** astronomy-engine on the CPU each frame feeds uniforms (Sun, Moon, planets via `GeoVector`/`Ecliptic`, libration, sidereal time and obliquity for Earth orientation). Live clouds are optional: GIBS (WMTS, products within ~3–5 h, one global image per day per layer, current-day tiles mostly empty), a community near-real-time cloud map, or NOAA's real-time geostationary composite (grey IR, 1 frame per 10 min). Always with a static-cloud fallback and no core dependency.
- **Assets and licences (keep `docs/ASSETS.md`: source, URL, licence, credit line, transformations):** NASA Blue/Black Marble: free to use; credit *NASA Earth Observatory*; no implied endorsement; confirm current NASA guidelines. NASA SVS Deep Star Maps 2020 (8k EXR, credit SVS; confirm terms; EXR must be converted). Solar System Scope textures: CC BY 4.0 per sources; the Earth day map may carry NASA's policy: check each file. **ESA/Gaia maps are CC BY-SA 3.0 IGO (ShareAlike): avoid unless the owner accepts that on derived textures [D7].**
- **Accessibility:** `prefers-reduced-motion` via `matchMedia`: no intro, sway or trails; scrub still works. Auto-moving content needs pause/stop/hide (WCAG 2.2.2, Level A). Canvas text is invisible to screen readers, so every label stays in the DOM, the sentence is `aria-live="polite"` and throttled, hotspots are keyboard-reachable, and the scene has a text description. Overlay text keeps contrast against the Sun bloom and the lit limb via scrims.
- **Privacy:** zero-prompt *approximate* location (edge geolocation headers or country level), precise only when the user taps "my sky"; Companions are local; presence is opt-in; no third-party trackers. The app has **no analytics today**: add cookieless, minimal events to measure §16 (`scene_ready_ms`, `fps_bucket`, `first_scrub_ms`, `share`, `fallback_reason`) **[D8]**.
- **PWA:** returning visitors see the previous build for one visit after a deploy (registerSW.js has no reload). Ship the `virtual:pwa-register` auto-reload fix with the first release.
- **Testing:** pure math stays unit-tested; a deterministic mode (`?t=` fixed time, fixed seed, `preserveDrawingBuffer` in test builds) for screenshot diffs; Playwright smoke at small viewports (headless GL is software-rendered and slow); a **committed** fps probe; a real-device checklist.
- **Initial budgets (to be validated by M0):** initial-route JS +≤ 5 kB gzip; lazy 3D chunk ≤ ~200 kB gzip with three.js or ≤ ~60 kB with OGL; first-view textures ≤ 2.5 MB over the wire, full set ≤ 12 MB; texture VRAM ≤ ~100 MiB on mid-tier phones; p50 ≥ 55 fps and p95 frame ≤ 25 ms at the default tier, 30 fps floor with auto-degrade; DOM time ≤ 1 s, ignition complete ≤ 4 s on mid-range 4G.

## 15. Milestones (rough sizing; gate each on the previous result)

| | Goal | Done when |
| :-- | :-- | :-- |
| **M0 Spike** (3–5 d) | Prove it. A `?gl=1` scene: Earth (day/night/clouds/atmosphere/tilt), Sun bloom as the light, lit Moon, catalogue stars and Milky Way, ring; Float and Stand cameras; scrub. KTX2 pipeline. Library recommendation. | **Go/no-go:** ≥ 45 fps median at the Standard tier on a real mid-range phone with ignition ≤ 4 s, a committed fps probe with results, a licence ledger, and a 60 s capture for the owner. **If no-go: ship "Enhanced 2D"**: cached star layer, baked glow sprites, textured Moon, soft Milky Way band (all cheap wins from our benchmarks). |
| **M1 Ignition** | Hero parity and beyond: the full scene inside the real overlay, fallback chain, tiers, a11y, PWA reload fix, analytics, PRD/CLAUDE.md amendments, rewritten layout contract. | Lint, test, build, browser smoke on desktop and phone; budgets met; reduced motion verified. |
| **M2 Touch time** | Scrub polish, tilt, trails, tails, coordinate-line hotspots, Motion ledger, return-visit summary, sound toggle, **Ambient mode** (fullscreen "clock you leave on": wake lock, night dimming, burn-in drift; verify wake-lock support). | The 5-second test passes (§16). |
| **M3 Wanderers and people** | Planets (feature #1), Companions, Moments and deep links. | Share loop works end to end. |
| **M4 Shared sky** | Opt-in presence, event "Look up now" moments, calendar feed; timed for the 2 Aug 2027 eclipse. | Privacy review passed. |
| **M5 Cosmic zoom** | Scale ladder (Great Year, Aeon), live clouds, ISS. | Optional. |

## 16. Success criteria

- **Jaw-drop test:** 10 first-time viewers, 5 seconds, no explanation. ≥ 7 describe it as *real* or *alive*; ≥ 6 grab and scrub within 15 s (hint allowed); ≥ 6 say they would show someone.
- **Readability:** the time is readable in under 1 s in every scene state (Sun bloom behind digits, bright limb, scrub).
- **Performance and robustness:** budgets in §14; fallback rate and context-loss rate tracked; no console errors.
- **Engagement (after analytics):** share rate, D7 return, scrub-per-session, fps buckets, ignition time.

## 17. Non-goals

First-person AR planetarium; accounts; astrology or horoscopes; photoreal to the point of noise; a heliocentric 3D toggle (living-sky Q2) in this effort; native apps and widgets (they need a native wrapper); ads; game mechanics.

*Amended 2026-11-28 at the owner's request (see [`roadmap.md`](../roadmap.md)): the heliocentric view moves from non-goal to Wave D, a Sun-centred view one gesture from the Earth-centred one. The first-person AR planetarium stays a non-goal: Wave C's My Sky is the ecliptic seen from where you stand (horizon, compass, the Sun, Moon, planets and the 13 constellations at their real altitude and azimuth), with no gyro AR and no deep-sky catalogue.*

## 18. Decisions to confirm (recommendation first)

| # | Decision | Recommendation |
| :-- | :-- | :-- |
| **D1** | Default frame | **Float** (Earth visibly spins), with **Stand** and **Dial** one gesture away. Prototype Float vs Stand in M0 and test with five people. |
| **D2** | Fidelity | **Cinematic restraint**: photographic bodies, hairline instrument skin, single light, one post pass. |
| **D3** | What Solar Arc α means on the landing | Show the **true** ecliptic position on the landing (the HUD's 1°/day α can name a different constellation for up to ~a week). Keep the Null Interval as a HUD and calendar convention, or define it explicitly as a scene state. Owner's philosophy call: decide before the coordinate line ships. |
| **D4** | Location | **Zero-prompt approximate** location by default; precise on demand. |
| **D5** | Connection scope | Companions and Moments in v1.5; presence in v2 for the 2027 eclipse. |
| **D6** | Time-warp on phones | Yes, through direct manipulation (no chips). |
| **D7** | Asset licences | Prefer NASA sources with credit; avoid CC BY-SA (Gaia) unless ShareAlike on textures is acceptable. |
| **D8** | Analytics | Cookieless, minimal events, so §16 is measurable. |

## 19. Risks and systems view

- **Iceberg:** events (visits, shares) ← patterns (novelty fades, daily glance persists) ← structures (renderer contract, asset pipeline, share and deep-link plumbing) ← mental model (*a clock tells the time* → *a clock tells where you are*).
- **Reinforcing loops:** wow → scrub → share → new visitors; companions and return summaries → habit. **Balancing loops:** fidelity costs frames, battery and bytes; effects erode calm and readability; opt-in presence limits growth but protects trust.
- **Leverage points:** the *scrub-and-snap-back* gesture (the one thing people will describe to friends); the **single Sun-vector uniform** that lights every body (coherence for free); the *sky sentence* as one text generator for the UI, share cards, calendar events and previews.
- **Inversion, what makes this fail:** pretty but janky on mid phones (measure early, tiers); heavy first load (lazy, progressive, budgets); clock unreadable under effects (numerals first, scrims, test); novelty wears off (return hooks, events, people); two different skies (α vs true longitude: single source of truth); licence surprises (ledger); motion sickness (reduced motion, pause); scope creep (gate on M0/M1); PWA staleness (reload fix); presence privacy (opt-in, coarse, ephemeral); battery and thermals (sustained mode, idle drop); doubled test surface (deterministic mode, committed probe).
- **Second-order:** a GPU hero makes DOM overlays harder to read and the layout contract (`SPEC`/`STRIP`) obsolete; two renderers must stay visually consistent; the bundle story changes; analytics changes the privacy stance.

## 20. Research notes (what changed our mind)

- **Time travel by touch works** (Apple Astronomy face: Crown scrub, tap to return, digits recede when you touch the Earth) → §8, snap-back as a principle.
- **Awe and time:** Rudd, Vohs & Aaker (2012) found awe made people feel they had more time and be less impatient; a 2019 two-study follow-up found no consistent effect on implicit time perception. Treat as a *design hypothesis* (present-moment attention), never as marketing copy.
- **Motion made visible:** GPU particle trails (persistent buffer) are the proven way to make velocity felt → §10.
- **Pole-sitter dials fail** half the planet → Float/Stand/Dial frames.
- **Texture VRAM** is the real mobile cliff, not draw calls → KTX2, tiers.
- **Gaia is CC BY-SA**; NASA terms need confirming per asset → ledger.
- **Presence is cheap enough** (Durable Object free tier) and there are open reference globes (PartyKit, NuxtHub) → v2 is feasible, and the 2 Aug 2027 eclipse gives it a date.
- **Awwwards trend** ("immersive 3D dominates"): the supporting statistic came from a secondary blog and is unverified; used only as colour.

Sources: Apple Watch faces <https://support.apple.com/en-us/guide/watch/apde9218b440/>, Six Colors <https://sixcolors.com/post/2015/06/apple-watch-face-off-astronomical-faces/>, Awe & time <https://pubmed.ncbi.nlm.nih.gov/22886132/> and <https://pmc.ncbi.nlm.nih.gov/articles/PMC7303062>, NASA GIBS <https://www.earthdata.nasa.gov/gibs>, Blue Marble <https://science.nasa.gov/earth/earth-observatory/history-of-the-blue-marble>, ESA Gaia <https://sci.esa.int/web/gaia/-/60196-gaia-s-sky-in-colour-equirectangular-projection>, NASA SVS Deep Star Maps <https://svs.gsfc.nasa.gov/4851>, Solar System Scope attribution <https://doc.qt.io/qt-6/qt3d-attribution-solar-system-scope.html>, GPU wind map <https://blog.mapbox.com/how-i-built-a-wind-map-with-webgl-b63022b5537f>, OGL <https://raw.githubusercontent.com/oframe/ogl/master/README.md> and <https://awesome.ecosyste.ms/projects/github.com%2Fjsulpis%2Fwebgl-libs-comparison>, three.js size <https://discourse.threejs.org/t/bloated-js-file/16176>, adaptive rendering <https://tombee.github.io/vibesmith-docs/reference/adaptive-rendering/>, KTX2 <https://www.donmccurdy.com/2024/02/11/web-texture-formats/>, WebGPU support <https://web.dev/blog/webgpu-supported-major-browsers>, motion accessibility <https://web.dev/learn/accessibility/motion>, autoplay <https://developer.chrome.com/blog/autoplay>, Durable Objects pricing <https://developers.cloudflare.com/durable-objects/platform/pricing> and free tier <https://developers.cloudflare.com/changelog/post/2025-04-07-durable-objects-free-tier/>, PartyKit globe <https://www.github.com/partykit/sketch-globe>, eclipse 2027 <https://en.wikipedia.org/wiki/Solar_eclipse_of_August_2,_2027>, live clouds <https://github.com/matteason/live-cloud-maps> and <https://sos.noaa.gov/datasets/clouds-real-time/>, world-clock apps <https://apps.apple.com/us/app/world-clock-time-zone-widget/id912698955>.

---

## Appendix A: guardrails from the current codebase

- `lib/sky.ts` stays pure and unit-tested; new bodies, libration and Earth orientation are added there, not in the renderer.
- Today's contract: `drawSky(ctx, view, frame)` with `SkyFrame {sky, meridianLon, showYou, twinkleT, starfield, cx, cy, rz}`; `SkyScene` owns the rAF loop and the model clock (DPR capped at 2). The Canvas 2D renderer stays as the fallback.
- The landing does not use `useCelestium()` and never reads `EQUINOX_TABLE`; keep it that way.
- Overlay text, controls and Menu remain DOM. `lib/skyLayout.ts` SPEC/STRIP must always match the overlay CSS; the layout contract is currently verified only by an uncommitted browser script: commit that script (or its successor) in M1.
- Repo conventions (`CLAUDE.md`): lint → test → build → browser smoke; TS strict; Tailwind `night-*` tokens; do not auto-start the dev server. Amend the *Framer Motion only* rule and PRD N4/§10 in M1.
- Orientation convention to preserve in the Stand/Dial frames: east on the right; the daily wheel turns anticlockwise; the Sun and Moon drift clockwise, like the HUD ring.
- The benchmark scripts behind §14 (fps probe, draw-strategy benchmarks) live in the previous session's scratch folder and may be gone; M0 re-creates and commits the probe.

## Appendix B: kickoff instructions for the implementing agent

1. Read this brief, `CLAUDE.md`, `docs/prd/living-sky.md`, `docs/plans/living-sky-landing.md`, then `src/components/Sky/*`, `src/lib/{sky,skyClock,starfield,skyLayout}.ts`, `src/pages/Landing.tsx`. Run `npm ci` in `celestium-spa` (a fresh worktree has no `node_modules`).
2. Do **not** write production code first. Run a short grill-me with the owner on D1, D3 and D4 (one question at a time, each with your recommendation), then write `docs/plans/immersive-sky.md` for M0.
3. Execute M0 only. Report the go/no-go table and the capture; wait for the owner before M1.
