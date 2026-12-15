# 🌑 Celestium

Planetary OS

> "We do not watch the clock. We watch the sky."

<img src="celestium-spa/public/vite.svg" alt="Celestium Banner" width="200" height="200">


## 🔭 The Mission
**Celestium** is a rejection of the Gregorian Calendar. It is a spatially-aware coordinate system that replaces arbitrary political labels (Monday, January, 12:00 PM) with raw astronomical telemetry.

It shows where the Earth is: first the sky itself, then an instrument that reads that position as coordinates.

---

## 🌌 What You See

| Page | What it is |
| :--- | :--- |
| `/` | **The sky.** The Sun, the Moon and the 13 constellations as they stand now, said in one plain sentence. Play a day, a month or a year. |
| `/cosmos` | **The instrument.** The coordinate vector below, live. |
| `/help` | **The manifesto.** The reasoning and the science. |

### The immersive sky

A WebGL2 rendering of the same sky, with the five naked-eye planets and five views:

* **Float** (the Earth spins under fixed stars), **Stand** (your place stays put and the sky wheels around it) and **Dial** (straight down on the ecliptic, like a clock face).
* **My Sky**: the ecliptic overhead from where you stand, with your horizon. Your location is asked only if you tap "Use my location", and is not stored.
* **System**: the same sky seen from the Sun.

Drag the Earth to turn time; let go and it eases back to now. Keys: ← → turn time, Space holds the moment, N returns to now, M opens the menu, Shift + arrows look around in My Sky and System.

`/cosmos` is the redone instrument laid over that same sky: the coordinate line, the calendar arc beside the true Sun, the sector, the observer, the next event, the Moon and tides. `/help` is the manifesto in the same look. Where WebGL2 cannot run, the 2D sky and a flat dial take over.

It is the default (`GPU_BY_DEFAULT` in `celestium-spa/src/lib/glDefault.ts`). Add `?gl=0` for the 2D sky and the flat instrument.

Every picture and star list is served by the app itself. Credits are in the menu and in [`docs/ASSETS.md`](docs/ASSETS.md).

---

## 🖼️ As a Wallpaper

Add `?wallpaper=1` to the address: `https://celestium-phi.vercel.app/?wallpaper=1`. No buttons or hints, and input does nothing. Every minute another view takes its turn (Float, Stand, Dial, My Sky, System and the instrument, in random order, each once a round), in real time, at most 30 frames a second. It fits the screen: type grows with large monitors; phones and short or narrow screens show only what reads at a glance (the clock and the sentence, or the coordinate line); words keep clear of the taskbar, the menu bar, the Dock and a phone's notch. With no menu, a small line credits the pictures.

| Add | To |
| :--- | :--- |
| `every=30` | give each view 30 seconds (at least 10; default 60) |
| `views=float,system` | show only these: `float`, `stand`, `dial`, `mysky`, `system`, `instrument` |
| `lat=51.5&lon=-0.1` | stand at your place (default Paris; it never asks) |
| `safe=0,0,60,0` | keep your own margins, px: top, right, bottom, left (for desktop icons, say) |
| `q=standard` or `q=lite` | use less of the GPU |

* **Windows:** [Lively Wallpaper](https://github.com/rocksdanister/lively). Add the address as a web page wallpaper (the + button); in Settings → Performance, pause it when an app is full screen and on battery.
* **Mac:** [Plash](https://sindresorhus.com/plash). Set the address as its website and have it deactivate on battery.
* **iPhone and iPad:** there are no live web wallpapers. Open the address in Safari, Share → Add to Home Screen, and open it from the home screen to run it full screen. To keep it lit, keep it plugged in and set Auto-Lock to Never.
* **Android:** the same: a web page cannot be the wallpaper. Chrome's menu → Add to Home screen, open it from there, and keep the screen on while it is plugged in.

Left running for days, it keeps itself current: every 3 hours it looks for a new version of Celestium and reloads into it, still a wallpaper (where service workers are unavailable, it gets the new version when it next reloads). If the computer is too busy to draw it smoothly (a game, a video call), it shows the plainer 2D sky and tries the full one again after 5 minutes, then at doubling intervals up to an hour.

---

## 📐 The Universal Syntax
Celestium displays time using a precise coordinate vector:

### `Σ :: Ω . α . λ | ρ`

| Symbol | Name | Value | Definition |
| :--- | :--- | :--- | :--- |
| **Σ** | **The Aeon** | `175k` | **Deep Time.** Cycles since the Theia Impact (Moon Formation). |
| **Ω** | **The Epoch** | `358°` | **Axial Precession.** The Earth's wobble. 0° = Perfect Polaris Alignment. |
| **α** | **Solar Arc** | `000-360` | **Orbital Progress.** 0° is the Vernal Equinox. Replaces Month/Day. |
| **λ** | **Lunar Phase** | `00-29` | **Illumination.** 00 = New Moon, 15 = Full Moon. |
| **ρ** | **Rotation** | `000-360°` | **The Spin.** The Earth's daily rotation relative to the Sun. |

---

## ⚙️ Core Protocols

### 1. True Solar Mode ("The Red Pill")
Standard clocks use "Mean Time" (Political Time). If you are in Spain but your time zone is aligned with Berlin, your "12:00 PM" is a lie.

* **Standard Mode (ISO):** Uses your system clock. 12:00 PM = 180°.
* **True Solar Mode:** Uses `navigator.geolocation` to calculate the exact millisecond the sun crosses **your** specific meridian.
    * **180.000°** is High Noon (Zenith).
    * It ignores Time Zones completely.

### 2. The Null Interval (Anomaly Handling)
The Earth's orbit is not a perfect integer (~365.24 days). A circle is 360°.
Celestium runs a perfect 360-degree cycle. When the **Solar Arc (α)** exceeds 360:

* The system enters the **Null Interval**.
* The dial's ring and the α readout turn **RED** (the arc has no value).
* The Solar Arc reads `NULL`.
* Society enters a period of calibration until the physical Vernal Equinox resets the cycle to 000°.

### 3. The Star Map
We utilize the **IAU Constellation Boundaries**. The dial renders a dynamic ring showing exactly which constellation is currently behind the Sun (e.g., Sagittarius, Ophiuchus).

---

## 🛠️ Tech Stack

* **Core:** React 19 + TypeScript + Vite
* **Sky:** Canvas 2D; raw WebGL2 (no 3D library) for the immersive views
* **Math:** `astronomy-engine` and `suncalc` (astronomy), `luxon` (time)
* **Styling:** Tailwind CSS
* **Animation:** Framer Motion in the 2D sky and the original HUD, CSS on the redone pages
* **State:** Zustand
* **PWA:** Fully installable as a mobile app.

---

## 🚀 Installation

The app lives in `celestium-spa/`.

```bash
git clone <this repository>
cd celestium/celestium-spa
npm ci
npm run dev      # development server: open the printed URL
npm run test     # Vitest
npm run lint
npm run build    # typecheck, then the production build
npm run preview  # serve that build
```

---

## 📂 Project Structure

```text
celestium-spa/src/
├── App.tsx                 // Router: / (sky), /cosmos (instrument), /help (manifesto)
├── pages/                  // Landing (the sky); Dashboard and Help (the original HUD and manifesto, no longer routed)
├── components/
│   ├── Sky/                // The 2D sky: canvas, readout, menu
│   ├── HUD/                // The original HUD, no longer routed: the SVG ring, star map and panels
│   └── common/             // SlotCounter and friends
├── gl/                     // The immersive sky, a separate chunk loaded only when asked for
│   └── instrument/         // The redone instrument and manifesto
├── hooks/                  // The coordinates: useCelestium and one hook per quantity
├── lib/                    // Pure, tested maths: sky, camera, planets, System, layout; astronomy.ts holds the constants
└── store/                  // Mode and focus
```
