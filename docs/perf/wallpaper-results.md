# Wallpaper mode (`?wallpaper=1`)

2026-12-05, branch `feat/wallpaper-mode` from `main` `24ca9fa` (not pushed). Without the flag nothing changes.

## 1. What it does

| | |
| :-- | :-- |
| Views | Float, Stand, Dial, My Sky, System, Instrument take turns, every one once a round in random order, never the same twice running (`lib/skyShuffle.ts`); `every=` (10 s to a day, default 60), `views=` |
| Transitions | the existing ones; the Instrument is its route, which keeps the query (history replaced, not grown); starts on a random view with no ignition; reduced motion cuts |
| Input | none: the page is `inert`, the renderer attaches no pointer, wheel or key listener, no controls, links or hints; `touch-action: none` so no pinch or swipe zooms or moves it |
| Time | real (`t=` ignored), no scrubbing, no auto tour |
| Frame rate | at most 30 (`lib/skyPacer.ts`); dynamic resolution knows the cap (late only past 41.7 ms: a 75 Hz screen's 40 ms is on time); the 20 fps watchdog sits below it |
| Location | Paris, or `lat`/`lon` (My Sky included); never asked |
| Screens | a stage about 1080 px on its short side scaled to fill (type grows on 1440p, 4K, 5K, ultrawide); at most 2560×1440 pixels drawn; relayout on resize, rotation, device-ratio change |
| Safe areas | `screen.avail*` where the page covers the screen (taskbar, menu bar, Dock), `env(safe-area-inset-*)` with `viewport-fit=cover` (only here), or `safe=top,right,bottom,left` |
| Compact (phones, short or narrow) | the clock and the sentence; the Instrument: coordinate line and dial |
| Large | wordmark, clock, ρ, date, sentence, the view's words; the Instrument's panels (open in two columns on a portrait tablet) |
| Credits | a quiet line while the pictures show (there is no Menu to hold the Credits; the Milky Way is CC BY 4.0) |
| 2D (no WebGL2, `?gl=0`) | one view, no controls |

## 2. Screens (`overlap.mjs --wallpaper`)

Every view on its own at every screen below, then live rotation, resize and device-ratio change. Each page: every word
inside the safe area and off every other, the framing model matching the DOM, no ring, name, planet or Earth in or under
the words, no name over a name, nothing clickable, the canvas within the budget, no console errors. Stills in
`docs/capture/wallpaper/` (not committed).

| Screen (CSS px @ ratio) | Stage scale | Layout | Pixels drawn | MP |
| :-- | --: | :-- | :-- | --: |
| 1920×1080@1 | 1 | full | 1920×1080 | 2.07 |
| 2560×1440@1 | 1.33 | full | 2560×1440 | 3.69 |
| 3840×2160@1 and @1.5 | 2 | full | 2560×1440 | 3.69 |
| 5120×1440@1 | 1.33 | full | 3620×1018 | 3.69 |
| 1440×900@2 | 1 | full | 2429×1518 | 3.69 |
| 1512×982@2 | 1 | full | 2382×1547 | 3.68 |
| 2560×1440@2 | 1.33 | full | 2560×1440 | 3.69 |
| 820×1180@2 | 1 | full (tablet) | 1601×2303 | 3.69 |
| 1180×820@2 | 1 | full | 2303×1601 | 3.69 |
| 1024×1366@2 | 1 | full | 1662×2218 | 3.69 |
| 390×844@3 | 1 | compact | 585×1266 | 0.74 |
| 430×932@3 | 1 | compact | 645×1398 | 0.90 |
| 375×667@2 | 1 | compact | 750×1334 | 1.00 |
| 360×800@3 | 1 | compact | 540×1200 | 0.65 |
| 412×915@2.625 | 1 | compact | 618×1373 | 0.85 |
| 844×390@3 | 1 | compact | 1266×585 | 0.74 |
| 1920×1080, 48 px taskbar (detected from `screen.availHeight`) | 1 | full | 1920×1080 | 2.07 |
| 390×844@3, notch 47 top, 34 bottom (`env()`) | 1 | compact | 585×1266 | 0.74 |
| 844×390@3, notch 47 left and right, 21 bottom | 1 | compact | 1266×585 | 0.74 |
| 1920×1080, `safe=40,200,60,120` | 1 | full | 1920×1080 | 2.07 |
| live: 390×844 → 844×390 → back; 820×1180 → 1180×820 → back | 1 | follows | follows | |
| live: 1920×1080 → 3840×2160 → 1280×720 → ratio 2 | 2, then 1 | full | 2560×1440 → 1280×720 → 2560×1440 | |

The device was a desktop (a mouse pointer), so the tier came from its hardware: phones drew at 1.5× (Standard), the
tablets at up to 2× within the budget. A real phone or tablet reads as touch and picks Standard, 1.5×, drawing less.

Found on the way, and fixed: a DevTools-emulated change of device ratio fires neither `resize` nor the `resolution`
media query (the page now compares them on each frame it draws); a two-finger pinch zoomed the wallpaper five times
(`touch-action: none` while it is one); phone digits stood a little taller than their box.

## 3. Runs for days (`scripts/perf/soak.mjs`)

`?wallpaper=1&every=10`, 1280×800, 12 minutes on the final code: 71 switches, every view 12 times, sampled on Float
once a round after a forced garbage collection; rounds are compared from the second (the first loads the Instrument).

| | First rounds | Last rounds |
| :-- | :-- | :-- |
| JS heap (median) | 6.84 MB | 7.06 MB (6.4 to 7.9 throughout) |
| DOM nodes | 219 | 219 |
| Event listeners | 181 | 181 |
| Live GPU objects | 10 buffers, 8 textures, 11 programs, 8 vertex arrays, 3 framebuffers, 1 renderbuffer, 4 queries | the same |
| WebGL contexts; history entries | 1; 2 | 1; 2 |
| Frame rate, render scale, watchdog | 30 fps, 1, quiet | the same |
| Console errors | none | none |

Two further guards for days of running: history entries are replaced, not pushed, and the shaders' seconds start again
each hour (a float loses the twinkle's fine steps after some days).

## 4. 30 fps against 60 (`scripts/perf/wallpaper-load.mjs`)

1920×1080, Cinematic (what this desktop picks), headless Edge on Intel Iris Xe, the sky page (60 fps) and the wallpaper
(30) interleaved, two rounds of 12 s each. GPU engine: Windows' utilisation counters for the browser's GPU process. CPU:
all the browser's processes.

| View | Build | fps | `draw()` p50 | GPU per frame | GPU engine | CPU (one core = 100 %) |
| :-- | :-- | --: | --: | --: | --: | --: |
| Float | page | 60.1 | 0.85 ms | 3.25 ms | 34 % | 76 % |
| Float | wallpaper | 30.0 | 0.85 ms | 3.02 ms | **15 %** | **32 %** |
| System | page | 60.1 | 0.95 ms | 2.25 ms | 28 % | 73 % |
| System | wallpaper | 30.0 | 0.70 ms | 2.35 ms | **13 %** | **30 %** |

Dynamic resolution and the watchdog know the cap: unit tests (30 and 40 ms frames never lower the scale or trip; missed
slots still do), `interact --only wallpaper` (30.0 fps, p50 33.3 ms, scale 1) and the soak (scale 1 throughout).

## 5. A new version (`scripts/pwa/repro.mjs run … --path`)

Two builds served from one origin, the service worker kept: the first visit after the "deploy" at
`/?wallpaper=1&every=10` loads the old build, updates and reloads onto the new one, still a wallpaper (query kept, page
inert). The same from `/cosmos?wallpaper=1`. A page left open does not ask for updates on its own (browsers check on
navigation), so a running wallpaper picks up a deploy only when it reloads: the README says so.

## 6. Sizes (gzip kB)

| | `main` | This branch |
| :-- | --: | --: |
| main JS chunk | 149.61 | 150.31 (+0.70) |
| main CSS | 6.24 | 6.24 |
| GL chunk | 50.48 | 50.97 (+0.49) |
| shared settings | 0.32 | 0.32 |
| lazy stylesheet (now `gl-*.css`) | 4.13 | 4.30 (+0.17) |
| Instrument and Manifesto chunk | 34.42 | 34.69 (+0.27) |
| wallpaper chunk, loaded only with the flag (precached by the service worker) | | 3.16 |
| **First view of `/`, JS plus CSS** | 210.78 | **212.14** (+1.36); +30.5 over the pre-switch `main`, budget +35 |

No new dependency, no third-party request, no binary asset (one text manifest, `public/wallpaper.webmanifest`).

## 7. Gates

| Gate | Result |
| :-- | :-- |
| `npm run lint` | 0 problems |
| `npm run test` | 46 files, 733 tests, all pass |
| `npm run build` | passes |
| Without the flag, against `main` (same frozen time, reduced motion, `q=standard`) | `/`, `/cosmos`, `/help`, `/?gl=0`, `/cosmos?gl=0` at 1280×800 and 390×844: same text, elements, files and pixels; the `/cosmos` pairs that vary (five name spans, a few pixels) vary the same way when `main` is compared with itself |
| `switch.mjs` | 20 of 20 |
| `fallback.mjs` | 20 of 20 |
| `interact.mjs` | every section but `instrument` in one run, 389 of 390 (the one miss counted Earth-map requests: this machine's build carries the untracked 4k textures; `stage` 37 of 37 without them), and `instrument` without its comparisons with the old pages, 29 of 29. Those comparisons crash on `main` too: the switch un-routed the old HUD they read |
| `interact.mjs --only wallpaper`, on the final code | 23 of 23 (the count of its Instrument checks follows how often the Instrument comes up) |
| `overlap.mjs` (the page, no flag) | 175 frames and 107 Instrument pages: 0 hard overlaps |
| `overlap.mjs --wallpaper` | 133 pages, 0 problems; the 911×512@1.5 screen added after, 6 of 6 |
| `soak.mjs`, 12 minutes | all pass (section 3) |
| PWA reload | stays a wallpaper (section 5) |

## 8. Open

* **Not tried on real devices.** Everything here is headless Edge with emulated screens, pointers and notches: not Lively,
  not Plash, not an iPhone, iPad or Android home-screen app. In particular, iOS honouring `viewport-fit=cover` set after
  load and a manifest without `start_url` is as the specs say, unverified.
* **A credit line was added** (not in the list of what to keep): with no Menu, nothing else credits the CC BY 4.0 Milky
  Way while it shows. Remove it only if crediting on the sky page is judged enough.
* **The wordmark stays** on large screens (neither in the keep list nor the hide list).
* **The 20 fps watchdog's fallback lasts until reload**, as on the page: a wallpaper that once stays below 20 fps for 5 s
  (a busy machine the host does not pause) shows the 2D sky until restarted. A retry could be worth adding.
* **No update check of its own:** see section 5. An hourly `registration.update()` in this mode would be a few lines.
* `interact.mjs --only instrument` still compares with the old pages and `regression.mjs` with the pre-switch routes:
  both need new baselines since the switch.
