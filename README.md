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

### The immersive sky (`?gl=1`, opt-in for now)

A WebGL2 rendering of the same sky, with the five naked-eye planets and five views:

* **Float** (the Earth spins under fixed stars), **Stand** (your place stays put and the sky wheels around it) and **Dial** (straight down on the ecliptic, like a clock face).
* **My Sky**: the ecliptic overhead from where you stand, with your horizon. Your location is asked only if you tap "Use my location", and is not stored.
* **System**: the same sky seen from the Sun.

Drag the Earth to turn time; let go and it eases back to now. Keys: ← → turn time, Space holds the moment, N returns to now, M opens the menu, Shift + arrows look around in My Sky and System.

With `?gl=1`, `/cosmos` is the redone instrument laid over that same sky: the coordinate line, the calendar arc beside the true Sun, the sector, the observer, the next event, the Moon and tides. `/help` is the manifesto in the same look. Where WebGL2 cannot run, the 2D sky and a flat dial take over.

The immersive sky becomes the default with one constant (`GPU_BY_DEFAULT` in `celestium-spa/src/lib/glDefault.ts`, off today). Then no flag is needed, and `?gl=0` gives the 2D sky and the flat instrument.

Every picture and star list is served by the app itself. Credits are in the menu and in [`docs/ASSETS.md`](docs/ASSETS.md).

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
* The Visualizer turns **RED**.
* The Solar Arc reads `NULL`.
* Society enters a period of calibration until the physical Vernal Equinox resets the cycle to 000°.

### 3. The Star Map
We utilize the **IAU Constellation Boundaries**. The visualizer renders a dynamic ring showing exactly which constellation is currently behind the Sun (e.g., Sagittarius, Ophiuchus).

---

## 🛠️ Tech Stack

* **Core:** React 19 + TypeScript + Vite
* **Sky:** Canvas 2D; raw WebGL2 (no 3D library) for the immersive views
* **Math:** `astronomy-engine` and `suncalc` (astronomy), `luxon` (time)
* **Styling:** Tailwind CSS
* **Animation:** Framer Motion on today's pages, CSS on the redone ones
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
├── pages/                  // Landing (the sky), Dashboard and Help (today's instrument and manifesto)
├── components/
│   ├── Sky/                // The 2D sky: canvas, readout, menu
│   ├── HUD/                // Today's instrument: the SVG ring, star map and panels
│   └── common/             // SlotCounter and friends
├── gl/                     // The immersive sky, a separate chunk loaded only when asked for
│   └── instrument/         // The redone instrument and manifesto
├── hooks/                  // The coordinates: useCelestium and one hook per quantity
├── lib/                    // Pure, tested maths: sky, camera, planets, System, layout; astronomy.ts holds the constants
└── store/                  // Mode and focus
```
