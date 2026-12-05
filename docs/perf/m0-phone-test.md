# M0 phone test: what only a real phone can tell us

The probe (`celestium-spa/scripts/perf/fps-probe.mjs`) runs in a headless Edge on a desktop GPU. Its numbers are
a regression meter, not a phone measurement: a throttled CPU does not slow a GPU, and an Intel Iris Xe is not an
Adreno or an Apple GPU. This page is for the one person who owns a phone and ten minutes. It also holds the
script for the five-person Float-versus-Stand test.

## 1. Put the build on your phone (no deploy, no account, nothing leaves your network)

On the computer, from `celestium-spa/`:

```
npm ci
npm run build
npx vite preview --host --port 4173
```

`vite preview` prints a `Network:` address such as `http://192.168.1.20:4173/`. Phone and computer must be on the
same Wi-Fi. When you are done, stop the server (Ctrl+C) and confirm nothing listens on 4173
(`netstat -ano | findstr :4173` prints nothing).

Open on the phone: `http://<that address>/?gl=1&perf=1`

- `gl=1` turns the GPU landing on (without it you get the normal 2D landing, unchanged).
- `perf=1` shows a small box at the bottom-right: fps, frame time p50 / p95 / max, CPU ms per frame, tier, DPR,
  render scale, the GPU's name, time to ready, and a **copy JSON** button.
- `q=lite`, `q=standard` or `q=cinematic` forces a tier; without it the page picks one. `intro=1` replays the
  ignition (otherwise it plays once and is remembered in this browser).

The page makes no network request outside this server: no analytics, no fonts, no textures from anywhere else.
It does not ask for your location (the pin is Paris unless you add `&lat=..&lon=..`).

## 2. What to do (about four minutes)

Let the overlay settle between steps; the numbers are a rolling window of the last 300 frames.

| # | Step | Look for |
| --: | :-- | :-- |
| 1 | Open the URL. Watch the first seconds without touching it. | The 2D sky first, a dip, then the Earth lighting up and a line of text. Any white flash or blank screen? How long until the Earth is there (the box's `ready` value)? |
| 2 | Leave it alone for 20 s. Note fps, p50, p95, scale. | Is it steady at 60 (p50 about 16.7 ms)? Does `scale` drop below 1.00 (the page is lowering its resolution to keep up)? |
| 3 | Drag the Earth sideways, slowly and then fast. Let go. | Does the Earth follow your finger? Does it ease back to now in about a second? Does SIMULATED appear while you are away from now? |
| 4 | Drag on empty sky, up and down. | The ring tips between the wide view and the flat Dial. Does the page scroll or zoom by itself? (It must not.) |
| 5 | Tap FLOAT, STAND, DIAL. Tap DIAL then STAND. | The camera swings round without a jump. Readable text throughout? |
| 6 | Tap DAY, then MONTH, then YEAR (turn the phone sideways if the buttons are hidden: they appear from 768 px wide). | The Sun and the Moon walk along the ring; the Earth does not strobe. |
| 7 | Double-tap empty sky. | The view returns to the default. |
| 8 | Rotate the phone. | The picture re-frames at once, nothing overlaps the clock or the sentence. |
| 9 | Leave it 60 s with `perf=1` open. Note whether the phone gets warm and whether fps drifts down. | Thermal throttling is the usual way a phone demo dies. |

## 3. Result template

Copy this, fill it in, and paste it to the coordinator with the JSON from **copy JSON** after step 2 and after
step 9.

```
Phone:            (model, OS and browser version)
Screen / DPR:     (from the box: dpr, canvas dpr, render WxH)
Tier chosen:      (lite / standard / cinematic; GPU name from the box)
Time to ready:    ms
Idle 20 s:        fps   p50   p95   max   cpu p50   scale
After 60 s:       fps   p50   p95   max   scale      warm? Y/N
Scrub (step 3):   smooth / stutters / does not follow
Tilt (step 4):    smooth / stutters ; page scrolled or zoomed by itself? Y/N
Chips (step 5):   fine / jump seen at ...
MONTH / YEAR:     fine / strobing / other
Fell back to 2D?  Y/N (if Y, what the console said: connect with chrome://inspect or Safari Web Inspector)
Anything unreadable or overlapping (screenshot please):
```

Targets from the brief (`docs/prd/immersive-sky.md`, section 14 budgets and the M0 gate in section 15): **at least 45 fps median at the
Standard tier on a real mid-range phone, ignition complete within 4 s**. The budgets behind it: p50 at least 55 fps
and p95 frame time at most 25 ms at the default tier, a 30 fps floor with automatic degrade, and no fallback to 2D
in a normal session.

## 4. The five-person test: Float or Stand?

The question the brief leaves open (D1): which frame reads as a clock, which one feels alive. This is a hallway
test, not a survey. It needs five people who have not seen the page, a laptop and ten minutes each.

Set-up: `?gl=1&cap=1&intro=0&t=<any time within 20 minutes of now>&frame=float` and `&frame=stand` in two tabs,
the same time in both so only the frame differs. (`cap=1` hides the SIMULATED badge, `t=` freezes the clock so
the two tabs agree; use live time without `t` if you would rather they see it move.) Alternate who sees which tab
first.

Say exactly this, and nothing else about the picture: "This is a clock for the sky. I will not explain it. Look at
it for a minute and think aloud."

After the minute, per tab, ask:

1. "Where is the Sun right now? Point to it." (Is it found, and how quickly?)
2. "Roughly what time of day is it where the little white dot is?" (Can the Earth be read as a clock?)
3. "Which way is the Earth turning? Which way is the Sun going?" (Do the two agree with what they see?)
4. "Does this feel alive? Calm? Confusing?" (one word each)

Then: "Which of the two would you rather leave open on a second monitor?" and "Which one would you show to a friend
first?"

Write down, per person: order seen, the answers, seconds to find the Sun, and any word they use for the Earth's
motion. After five people, count: which frame was read as a clock more often (Q2), which one was found faster
(Q1), which one "alive" and which one "confusing" were said of, and which one was chosen in the last two
questions. The M0 hypothesis, to be confirmed or killed: **Stand reads better as a clock, Float feels more
alive.** If five people split three-two or worse, take the result as "no preference" and keep the default.
