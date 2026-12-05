// System: the same sky seen from the Sun. Positions from the Sun (AU) turned into the scene's frame, distances squeezed so
// the inner planets can be told apart and Saturn still fits inside the ring, orbits as samples of the real positions, the
// sight line from the Earth through a body to the zodiac ring, and how it all fits on the screen. Pure.
import * as Astronomy from 'astronomy-engine';
import { orbit } from './skyCamera';
import type { CameraPose } from './skyCamera';
import { FOV_Y_DEG, MOON_RING_SHARE, RING_RATIO } from './skyFraming';
import type { Framing } from './skyFraming';
import { eqjToScene } from './skyGl';
import { phoneReadoutBottom, SPEC } from './skyLayout';
import { mySkyNoteRect, overlayClass, overlayRects, wallpaperOverlay } from './skyOverlayModel';
import type { Rect } from './skyOverlayModel';
import { length, mat3Apply, normalize } from './vec';
import type { Mat3, Vec3 } from './vec';

const RAD = Math.PI / 180;
const DAY_MS = 86400e3;
const NAME_ABOVE = 28;                // px kept above and below the ring for the constellation names (the Sun's steps further out)
const NAME_BESIDE = { narrow: 36, wide: 84 };   // and beside it: three letters on a narrow screen, whole names from 560 px

export type OrbitBody = 'Mercury' | 'Venus' | 'Earth' | 'Mars' | 'Jupiter' | 'Saturn';
export const ORBIT_BODIES: readonly OrbitBody[] = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn'];
export const PERIOD_DAYS: Record<OrbitBody, number> = { Mercury: 87.969, Venus: 224.701, Earth: 365.256, Mars: 686.98, Jupiter: 4332.589, Saturn: 10759.22 };

// From the Sun, AU, in the scene frame (the true ecliptic of `frame`'s date).
export function helio(body: OrbitBody, date: Date, frame: Mat3 = eqjToScene(date)): Vec3 {
    const v = Astronomy.HelioVector(Astronomy.Body[body], date);
    return mat3Apply(frame, [v.x, v.y, v.z]);
}

// Distances squeezed, in units of the ring's radius: logarithmic, so farther is still farther. Not to scale.
export const compressAu = (au: number): number => 0.292 + 0.181 * Math.log(au);

export function squeeze(v: Vec3): Vec3 {
    const k = compressAu(length(v)) / length(v);
    return [v[0] * k, v[1] * k, v[2] * k];
}

// One orbit as n squeezed samples over one period centred on the date (all in the date's frame), to be drawn closed.
export function orbitPoints(body: OrbitBody, date: Date, n: number): Vec3[] {
    const frame = eqjToScene(date);
    return Array.from({ length: n }, (_, i) => squeeze(helio(body, new Date(date.getTime() + (i / n - 0.5) * PERIOD_DAYS[body] * DAY_MS), frame)));
}

// The look from the Earth: straight to the planet, then a curve to the point on the ring (radius 1) at the longitude the
// ephemeris gives. Squeezing the distances bends the line a little; the ring stays honest. earth and planet are squeezed.
export function sightLine(earth: Vec3, planet: Vec3, lonDeg: number, n: number): Vec3[] {
    const end: Vec3 = [Math.cos(lonDeg * RAD), Math.sin(lonDeg * RAD), 0];
    const chord: Vec3 = [end[0] - planet[0], end[1] - planet[1], end[2] - planet[2]];
    const way = normalize([planet[0] - earth[0], planet[1] - earth[1], planet[2] - earth[2]]);
    const m = length(chord);
    const curve = Array.from({ length: n }, (_, i): Vec3 => {
        const t = (i + 1) / n, t2 = t * t, t3 = t2 * t;
        const a = 2 * t3 - 3 * t2 + 1, b = (t3 - 2 * t2 + t) * m, c = -2 * t3 + 3 * t2, d = t3 - t2;
        return [0, 1, 2].map((k) => a * planet[k] + b * way[k] + c * end[k] + d * chord[k]) as unknown as Vec3;
    });
    return [earth, planet, ...curve];
}

// The free part of the screen: under the readout on a phone, right of it in a short window, above the line of words.
export function systemStage(w: number, h: number): Rect {
    const wallpaper = wallpaperOverlay();
    if (wallpaper) return wallpaper.system;
    const cls = overlayClass(w, h);
    const note = mySkyNoteRect(w, h).y0;                     // the line of words sits above the chips in every layout
    if (cls === 'phone') return { x0: 4, y0: phoneReadoutBottom(w) + 4, x1: w - 4, y1: note - 2 };
    if (cls === 'short') return { x0: SPEC.corner.right + 4, y0: 6, x1: w - 4, y1: note - 2 };
    return { x0: 4, y0: w < 1100 ? SPEC.corner.bottom + 4 : 16, x1: w - 4, y1: Math.min(note, overlayRects(w, h)[2].y0, h - 100) - 4 };
}

export interface SystemFit { cx: number; cy: number; rPx: number; pitchDeg: number }

// The ring as large as the stage allows at the view's tilt (given, or else one whose ellipse suits the stage's shape: more
// steeply from above on a tall screen), allowing for the near side of the ellipse looming a little larger than the far one.
export function systemFit(w: number, h: number, tiltDeg: number | null = null): SystemFit {
    const s = systemStage(w, h);
    const halfW = (s.x1 - s.x0) / 2 - (w < 560 ? NAME_BESIDE.narrow : NAME_BESIDE.wide), halfH = (s.y1 - s.y0) / 2 - NAME_ABOVE;
    const pitchDeg = tiltDeg ?? Math.min(68, Math.max(w >= h ? 50 : 35, Math.asin(Math.min(1, halfH / halfW)) / RAD));
    const sin = Math.sin(pitchDeg * RAD);
    const loom = (r: number) => (Math.cos(pitchDeg * RAD) * r * Math.tan((FOV_Y_DEG / 2) * RAD)) / (h / 2);
    let rPx = Math.min(halfW, halfH / sin);
    for (let i = 0; i < 3; i++) rPx = Math.min(halfW * (1 - loom(rPx) ** 2 / 2), (halfH * (1 - loom(rPx) ** 2)) / sin);
    const q = loom(rPx), down = (rPx * sin) / (1 - q), up = (rPx * sin) / (1 + q);
    return { cx: (s.x0 + s.x1) / 2, cy: (s.y0 + s.y1) / 2 - (down - up) / 2, rPx, pitchDeg };
}

// The camera for it, in the Earth views' own terms: the same ring radius (so the ring does not move between the two), the
// Sun at the middle.
export function systemFraming(w: number, h: number, fit: SystemFit): Framing {
    const cls = overlayClass(w, h);
    const R = RING_RATIO[cls], ppu = fit.rPx / R;
    const distance = h / 2 / Math.tan((FOV_Y_DEG / 2) * RAD) / ppu;
    return {
        fovYDeg: FOV_Y_DEG, distance, near: Math.max(0.3, distance - 2.6 * R), far: distance + 2.6 * R,
        ringRadius: R, moonRingRadius: R * MOON_RING_SHARE[cls], ppu, cx: fit.cx, cy: fit.cy, rz: fit.rPx,
        shiftX: (2 * fit.cx) / w - 1, shiftY: 1 - (2 * fit.cy) / h, cls,
    };
}

export const systemPose = (pitchDeg: number, yawDeg: number): CameraPose => orbit(pitchDeg * RAD, yawDeg * RAD);

// System's words: where the Earth is on its orbit, then that the view is not to scale and at NOW what moves it. While a
// planet's sight line is drawn it says why the line bends, so nobody takes the curve for light bending. Each line fits a phone.
export function systemNote(lonDeg: number, au: number, atNow: boolean, narrow: boolean, bent = false): string {
    const scale = bent ? (atNow && !narrow ? 'Squeezed distances bend lines · try YEAR' : 'Squeezed distances bend the sight line')
        : atNow ? (narrow ? 'Not to scale · drag the Earth' : 'Not to scale · try YEAR') : 'Distances and sizes not to scale';
    return `Earth ${Math.round(lonDeg) % 360}° round the Sun · ${au.toFixed(3)} AU\n${scale}`;
}
