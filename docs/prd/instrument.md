# PRD: the Instrument (`/cosmos`) in the look of the immersive sky (Wave E)

Status: approved by the owner on 2026-12-04 (decisions E-D1 to E-D5; E-D6 stands as recommended). Written 2026-11-29. Part of the single PR in [`roadmap.md`](../roadmap.md). Related: [`immersive-sky.md`](immersive-sky.md) (the landing), `philosophy.md`, `calendar.md`.

## 1. Intent

The landing makes you *feel* the spin. The Instrument lets you *read and trust the coordinate*: "where are we?" in numbers (`Σ :: Ω . α . λ | ρ`), with every number tied to a place in the sky. Today the two do not look like one product. The landing is a calm, photographic night observatory; the Instrument is a neon retro HUD in a different palette, different fonts, boxed panels, glow text, scanlines and sci-fi copy. The first thing a visitor sees after "Open the instrument" is a different world.

**Goal: the Instrument is the same world seen with precision, and the move between the two is one continuous motion, not a page change.**

## 2. What exists (kept) and what changes

Kept exactly, because `CLAUDE.md` calls it the spec: the God String and the meaning of each symbol; the Null Interval (more than 360 days since the equinox, arc reads NULL, countdown to the next equinox); TRUE_SOLAR with its safety eject when geolocation is denied; the static Aeon and Epoch; `EQUINOX_TABLE`; the hooks (`useCelestium` and the per-quantity hooks) and their numbers. The redo changes how it looks and is composed, never what it computes: a golden test pins every displayed value to the old page's for the same instant.

What the page holds today (about 700 lines of presentation over about 600 of hooks): the header and the God String with rolling digits and a red NULL state; a left card (Cosmic Sector: constellation and season; Observation Deck: ISO or SOLAR protocol, LAT and LON, locate, recalibrate, manual override); a flat SVG dial (13 constellation labels, the gold solar arc, VE, AE, SS, WS markers, a Moon-phase disc, a rotation pointer); a right card (next visible event with T-minus, a legend); a footer (kinetic year or null interval, the manual, lunar effects as tides). `/help` is the same retro look.

The gap, side by side:

| | Landing | Instrument today |
| :-- | :-- | :-- |
| Palette | `night-*` (bg `#05070f`, text `#dfe6f5`, sun `#ffce8a`) | `celestium-*` neon amber `#FFB800`, cyan `#00D1FF`, red |
| Type | system serif for the sentence, system mono for numbers | Share Tech Mono and Michroma web fonts |
| Chrome | hairlines, no boxes | boxed glass panels, glow text, grain, scanlines, header flicker |
| Picture | photographic Earth, Sun, Moon on a hairline ring | flat SVG dial, a grey Moon disc |
| Voice | quiet, precise, units | "TRIANGULATING...", "SYNC LOCAL VECTOR", "SCANNING DEEP SPACE..." |
| Motion | eased orbit between views, scrub with snap-back | panels slide in, a 3D tilt on mode change |

## 3. Principles

1. **One world.** Same palette, type, hairline skin, motion, copy voice. No `celestium-*` neon left on the page.
2. **The picture is the instrument.** The numbers annotate a live scene, not a diagram beside it.
3. **Every symbol is a place.** Touching `Σ`, `Ω`, `α`, `λ` or `ρ` shows what it is, its live value, and where it is in the picture (the existing focus behaviour, kept and calmed).
4. **Precise and quiet.** Numbers with units, no exclamation marks, no theatre in the copy.
5. **Honest about the two suns.** The calendar arc `α` (1 degree a day, with its Null Interval) and the true ecliptic longitude the landing draws can differ by days of arc late in the year. The Instrument shows both, labelled, and says why. (This answers brief decision D3 by showing both instead of choosing.)
6. **Degrades, never breaks.** No WebGL2 or the lite path: a restyled flat dial in the same layer.

## 4. The design (recommended: "one world")

**Scene.** `/cosmos` is the same GPU scene in the Dial frame (top-down, meridian at the top: the flat clock face the old dial was reaching for), with the instrument layer on top. Navigating between `/` and `/cosmos` keeps the scene alive (a layout route hosts it; the two pages are overlays): the camera orbits from Float to Dial while the instrument layer fades in, and back. `/cosmos` and `/help` keep working as URLs.

**The coordinate line.** The God String at top centre, large tabular mono numerals in `font-sky-mono`, the rolling digits kept (restyled: warm `night-sun` for `α`, cool moon-white for `λ` and `ρ`, quiet dim for `Σ` and `Ω`, a calm red only for NULL). It is the same component the landing can adopt later, so the two cannot drift. Each symbol is focusable, named, and opens a small card (definition, value, "where": the ring, the Moon, the daily spin highlighted in the scene).

**The layer.** Hairline annotations around the scene instead of boxed panels:
- *Calendar arc.* `α` drawn as a gold hairline arc on the ring from the vernal equinox, with VE, SS, AE, WS ticks (the old legend becomes the ring's own labels) and the true Sun marked beside it, with the difference in degrees. In the Null Interval the ring reads NULL and the countdown ("alignment pending, 4 d 6 h") replaces the arc.
- *Sector.* The constellation `α` falls in and the season, in the sky voice.
- *Observer.* Protocol as a two-way segmented control (Civil, True solar, same look as the Menu's Earth control); latitude and longitude with units; a quiet status line ("Using Paris, the default", "Locating", "Location set"); locate and enter-by-hand as text actions. Behaviour unchanged, including the eject.
- *Next event.* Name, time left, date, from the existing hook.
- *Moon.* The lit Moon with its phase and the tide status.
- *Manifesto.* One link; the page keeps its content and takes the new type and spacing.

**Motion and responsive.** The layer ignites in sequence (digits roll in, annotations fade), all of it off under reduced motion. Desktop: scene centred, annotations around it, no vertical overflow at 1280 by 800. Phone: scene on top, then the layer as a short vertical stack of collapsible sections; the God String stays one line.

**Chrome.** The same Menu control as the landing, with Sky, Instrument and Manifesto as its pages; the old "[ SKY ]" and "[ SYSTEM MANUAL ]" brackets go.

## 5. Delivery shape (for the worker)

- **E1 (safe, ships on its own).** Restyle the DOM layer and the flat SVG dial into the new look (tokens, type, hairlines, copy, responsive), with the golden test and the existing focus behaviour. This is also the permanent no-WebGL2 path.
- **E2 (the wow).** The persistent scene: a layout route hosting `SkyScene`, the Dial frame as the Instrument's background, the Float-to-Dial camera transition on navigation, the calendar arc and the true Sun drawn in the scene. Needs a short plan reviewed before code.
- **E3.** The Manifesto page in the new look.
- **Debt to pay in this wave.** `EQUINOX_TABLE` covers 2024 to 2028 only, and `useSolar` breaks outside it: on 1 January 2029 the Instrument would stop working. Extend it (generated once from `astronomy-engine`'s equinox search, with a test comparing every row), as `CLAUDE.md` instructs ("extend the table when needed").
- Budgets: the landing's initial-route budget is unaffected; `/cosmos` adds the lazy GL chunk, which the landing visitor already cached. The HUD's own code shrinks. No new runtime dependency.

## 6. Success criteria

1. **One product test.** Five people click from the landing to the Instrument and back and are asked whether it was the same app: at least four say yes.
2. **Numbers unchanged.** A golden test: for fixed instants (including a Null Interval one and a TRUE_SOLAR one) every displayed value equals the old page's.
3. **Legible and accessible.** Every symbol is focusable and named; text contrast AA; reduced motion honoured; 1280 by 800 does not overflow vertically; phone layout has no horizontal scroll.
4. **No neon left.** No `celestium-*` colour, `glow-text`, grain or scanline on the page (a grep check in the proof).
5. **Does not die in 2029.** The equinox table test passes through 2040.
6. **Fallbacks.** No WebGL2 and context-lost land on the flat dial in the same layer, with the same numbers.

## 7. Non-goals

New domain concepts; changing the God String's format or meaning; accounts; the Instrument as a data-entry tool; the old neon look; analytics events in this wave (D8 is separate).

## 8. Decisions (approved by the owner, 2026-12-04)

| # | Decision | Chosen |
| :-- | :-- | :-- |
| **E-D1** | How far does "matching" go? | **One world**: the Instrument is the Dial frame of the same scene, with a continuous camera move from the landing. Fallback: the restyled flat dial. (Cheaper alternative: restyle the flat page only, no photographic Earth; it ships faster but will still feel like a second product.) |
| **E-D2** | Copy voice | Replace the sci-fi copy with the landing's quiet, precise voice. |
| **E-D3** | The two suns (D3) | Show both, the calendar arc and the true Sun, with the difference. |
| **E-D4** | Manifesto page | Restyle it in this wave, content unchanged. |
| **E-D5** | `EQUINOX_TABLE` | Extend to 2040 now, generated, with a test. |
| **E-D6** | Order | After Waves B to D (the scene is then complete and the Instrument reuses its parts); the E1 restyle can start earlier if the owner wants a first look sooner. |

## 9. Risks (systems view)

- *Reinforcing:* the landing creates wonder, the wonder creates the question "what does this number mean?", the Instrument answers it and sends the visitor back to the sky. The shared coordinate-line component and the continuous camera move are the leverage points: they make the loop one gesture.
- *Balancing:* the usage window and the frame budget. The Instrument must not turn the cheap page into the heavy one: it reuses the cached scene, and E1 is deliverable without any GPU work.
- *Drift:* two pages with two styling systems will diverge again. One token set and one shared coordinate-line component is the guard; the "no neon left" check keeps it honest.
- *Scope:* E2 changes how the landing is mounted. It gets a plan and its own verification, and E1 does not depend on it.
