# M0 final report: evidence list

Worktree `C:\Users\nagal\orca\workspaces\calendar\immersive-webgl`, branch `feat/immersive-webgl` (from `main` a7899e9). Nothing pushed, no PR.
The measurements, tables and reasoning are in `docs\perf\m0-results.md`; this page is the checklist.

## (a) Commits (`git log --oneline main..HEAD`)

```
f6547a7 docs: M0 results with go/no-go and probe, phone test, plan amendments
e0baa69 test(sky): fallback, default-route, faint-star and video proofs; overlap check judges what is drawn
583be19 feat(sky): one Earth size in every pose, masked hairline, far-first draw order, watchdog grace
8f9d182 feat(assets): 36,000 decorative faint stars so the hero sky is not empty
6092959 fix(sky): readable earthshine; capture the Moon from the night side
adc3d1e test(sky): capture, overlap-check and fps-probe scripts for the GPU landing
7a43c20 feat(sky): hero composition, touch time, ignition and perf bookkeeping in the GPU landing
f497589 feat(assets): ship the 2k texture set, star catalogues and the licence ledger
072a798 feat(sky): framing solver, heading chooser, overlay model, picking, label placement and stand swing
a35a096 feat(sky): stand-side switch, debug graticule, body positions; Earth look pass
2345f4b feat(sky): raw WebGL2 renderer for the immersive landing behind ?gl=1
bc9a3a3 feat(sky): hairline ring geometry and a mirror option on the projection
392da55 feat(assets): fetch, build and bake-off scripts for the immersive textures
5767cee feat(sky): orbit camera, Float/Stand blend, dial framing, 4x4 matrices
56113c0 feat(sky): pure controllers for the GPU landing
6202231 test(sky): satisfy prefer-const in the libration latitude test
1a7804d feat(sky): pure orientation math for the immersive scene
c282e11 docs: record Gate 1 amendments in the M0 plan
c5caa14 docs: immersive sky M0 plan
dc4d4d6 docs: immersive sky intent brief
```

## (b) Gates (from `celestium-spa/`)

- `npm run lint`: 0 errors. `npm run test`: **363 passed in 22 files** (the 87 existing tests among them). `npm run build`: passes (`tsc -b` then Vite).
- Main chunk gzip **175.59 kB before, 178.74 kB after (+3.15)**; CSS 6.04 to 6.61 kB (+0.57); initial route **+3.72 kB** against a +5 kB budget.
  Lazy GPU chunk **24.24 kB gzip** (65.7 kB raw, raw WebGL2, no library). PWA precache 540.9 KiB (6 entries) to 616.3 KiB (7): the chunk is precached, textures are not.

## (c) Go / no-go

Table in `docs\perf\m0-results.md` section 1. Summary: footprint, budgets, licence ledger, probe and capture pass; **the deciding criterion
(at least 45 fps median at Standard on a real mid-range phone) cannot be measured here and stays open for the owner's phone test**
(proxy at 4x CPU throttle on a phone viewport: 60 fps median, p95 33 ms; at 6x the watchdog hands over to Canvas 2D); ignition is
borderline on 4G. Recommendation: go to M1 behind `?gl=1`, conditional on the phone test and on two M1 items (start the ignition when
the Earth and stars are in; main-thread diet). If the phone test fails after that, ship Enhanced 2D.

## (d) Paths

- Plan `docs\plans\immersive-sky.md`; ledger `docs\ASSETS.md`; results `docs\perf\m0-results.md`; phone test and five-person script `docs\perf\m0-phone-test.md`; probe data `docs\perf\m0-probe.json`.
- Captures (gitignored) `docs\capture\`:
  - Float, Stand, Dial at DPR 2: `t4b\float-1280x800@2x.png`, `t4b\stand-1280x800@2x.png`, `t4b\dial-1280x800@2x.png`, `t4b\float-390x844@2x.png`, `t4b\stand-390x844@2x.png`, `t4b\dial-390x844@2x.png`; Stand at the user's noon `t4b\stand-noon-*@2x.png`.
  - Seasons `t4b\season-mar20 | jun21 | sep22 | dec21-1280x800@2x.png` and `-390x844@2x.png`; crops at DPR 3 `t4b\crop-earth-terminator@3x.png`, `crop-moon-earthshine@3x.png`, `crop-sun-on-ring@3x.png`.
  - Sheets `sheets\scrub-8frames.png`, `sheets\orbit-dial-to-stand.png`, `sheets\intro-8frames.png`, `sheets\float-24h.png`, `sheets\stand-24h.png` (+ `float-vs-stand.json`).
  - 60 s sessions `video\desktop-1280x800.mp4` (78 s), `video\phone-390x844.mp4` (67 s) and their contact sheets.
  - Proof stills `fallback\no-webgl2.png`, `fallback\context-lost-twice.png`, `t6\reduced-motion.png`.

## (e) Fallback and reduced motion

`node scripts/capture/fallback.mjs`: WebGL2 forced to `null`, and the context lost twice: both end on the Canvas 2D landing (not blank, clock and
sentence present, no GPU canvas, no chips), 10 of 10 checks, no console errors. It found and fixed a real bug (a restored context lost
`EXT_color_buffer_float`). `node scripts/capture/interact.mjs`: reduced motion has no sway and no ignition, scrub still works; 24 of 24 checks.

## (f) Default route unchanged

`node scripts/capture/regression.mjs` (a `main` server and this branch, fake clock, six viewports at 2x): same DOM text, same canvas count,
no GPU canvas or chips, no texture or star request, no console error, no box-filtered pixel more than 3 levels from `main`. The existing tests all pass.

## (g) Review notes N1 to N4 and the open items

- N1 Stand pumping: fixed. One Earth size in every pose (154.3 px radius at 1280x800 over all 24 hours), hairline masked near the screen edge and
  the text, labels hidden within 12 px of the edge; `overlap.mjs` checks the edge margin; 91 frames, 0 hard overlaps. Proof `sheets\stand-24h.png`.
- N2 stair-stepped hairline: the hairline already had analytic coverage; the steps were edge-on ticks and the Moon's hard cut against the Earth's limb. Ticks fade when they collapse, the far body is drawn first.
- N3 empty sky: 36,000 faint stars, 1,234 visible on the Sep 22 still at DPR 2 (`faint-count.mjs`; 400 asked), flagged decorative.
- N4 Moon as a hat: limb darkening plus the far-first draw order.
- Float versus Stand: Stand is the better clock (pin visible 24/24 h against 12/24, Sun to pin down to 54 px), Float the calmer poster that shows the Earth turn; Stand moves three times more per pixel. The owner decides (five-person script ready).
- Open: real-phone fps; ignition on 4G; main-thread cost under CPU throttle; clouds are a placeholder; ESO credit due by M1; Milky Way misses on Sep 22 and on small phones; Cinematic uses 4k textures that are not committed.
