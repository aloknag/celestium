// My Sky: standing at the pin and looking out. Where you look and how wide, the sky's light as the Sun climbs, the words,
// and when a planet under the horizon comes up. Pure: the renderer gives it the horizon frame (lib/skyHorizon.ts).
import { lookAt, mat4Mul, perspectiveShifted, project } from './mat4';
import type { View } from './skyCamera';
import { horizonDir } from './skyHorizon';
import type { AltAz, Horizon } from './skyHorizon';
import { pixelRay } from './skyPick';
import { SIDEREAL_DAY_MS } from './skyScrub';
import { cross, dot, normalize } from './vec';
import type { Vec3 } from './vec';

const RAD = Math.PI / 180;
const norm360 = (x: number) => ((x % 360) + 360) % 360;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export interface Look { az: number; alt: number }            // where the middle of the screen looks, degrees
export type Place = 'default' | 'pin' | 'mine';               // Paris, a pin from the URL, or the location asked for in the Menu
export type LookKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
export interface Daylight { day: number; dusk: number; stars: number; milkyWay: number }

// About 100 degrees across a wide screen, at most 100 degrees tall on a phone, at least 64 degrees tall in a short window.
export function skyFov(w: number, h: number): { tanX: number; tanY: number; fovYDeg: number; focalPx: number } {
    const aspect = w / h;
    const tanY = clamp(Math.tan(50 * RAD) / aspect, Math.tan(32 * RAD), Math.tan(50 * RAD));
    return { tanX: tanY * aspect, tanY, fovYDeg: (2 * Math.atan(tanY)) / RAD, focalPx: h / 2 / tanY };
}

// The first look: south from the north, north from the south, with the horizon low on the screen and the ground under it.
export function defaultLook(latDeg: number, w: number, h: number): Look {
    const horizonDown = w >= h ? 0.77 : 0.72;
    return { az: latDeg >= 0 ? 180 : 0, alt: Math.atan((2 * horizonDown - 1) * skyFov(w, h).tanY) / RAD };
}

// The observer is at the origin; the ecliptic, the Sun, the Moon and the planets are put round them.
export function skyView(h: Horizon, look: Look, w: number, height: number): View {
    const fwd = horizonDir(h, look.alt, look.az);
    const up = horizonDir(h, look.alt + 90, look.az);
    const right = normalize(cross(fwd, up));
    const f = skyFov(w, height);
    const proj = perspectiveShifted(f.fovYDeg, w / height, 0.05, 100, 0, 0, false);
    return {
        vp: mat4Mul(proj, lookAt([0, 0, 0], fwd, up)), proj,
        viewRot: [right[0], up[0], -fwd[0], right[1], up[1], -fwd[1], right[2], up[2], -fwd[2]],
        eye: [0, 0, 0], right, up, fwd, tan: [f.tanX, f.tanY], shift: [0, 0], mirror: false, fovYDeg: f.fovYDeg, dist: 0,
    };
}

// Where a direction in the sky is on the screen (CSS px); front is false behind the viewer, where x and y mean nothing.
export function toScreen(v: View, dir: Vec3, w: number, h: number): { x: number; y: number; front: boolean } {
    const p = project(v.vp, [dir[0] * 10, dir[1] * 10, dir[2] * 10], w, h);
    return { x: p.x, y: p.y, front: p.w > 0.05 };
}

export const onGround = (v: View, x: number, y: number, zenith: Vec3, w: number, h: number): boolean => dot(pixelRay(v, x, y, w, h), zenith) < 0;

// Dragging the sky: it follows the finger. The look stays between the horizon and the zenith.
export function dragLook(look: Look, dx: number, dy: number, focalPx: number): Look {
    const deg = (px: number) => px / focalPx / RAD;
    return {
        az: norm360(look.az - deg(dx) / Math.max(Math.cos(look.alt * RAD), 0.35)),
        alt: clamp(look.alt + deg(dy), 0, 90),
    };
}

export function keyLook(look: Look, key: LookKey): Look {
    if (key === 'ArrowLeft' || key === 'ArrowRight') return { az: norm360(look.az + (key === 'ArrowRight' ? 10 : -10)), alt: look.alt };
    return { az: look.az, alt: clamp(look.alt + (key === 'ArrowUp' ? 7.5 : -7.5), 0, 90) };
}

export function easeLook(from: Look, to: Look, k: number): Look {
    const turn = ((to.az - from.az + 540) % 360) - 180;
    return { az: norm360(from.az + turn * k), alt: from.alt + (to.alt - from.alt) * k };
}

// Dragging the ground turns time. The sky near the horizon moves left to right as seen from the northern hemisphere and
// right to left from the southern one, whichever way you face, and the drag goes the same way.
export const scrubSign = (latDeg: number): 1 | -1 => (latDeg >= 0 ? 1 : -1);

// The sky's light with the Sun's altitude: night below -18 degrees, then twilight, then a muted day. day is the blue of the
// air, dusk the glow of twilight, stars and milkyWay how much of each still shows.
export function daylight(sunAltDeg: number): Daylight {
    return {
        day: smooth(-14, 10, sunAltDeg) ** 2,
        dusk: smooth(-18, -4, sunAltDeg) * (1 - smooth(0, 12, sunAltDeg)),
        stars: 1 - smooth(-12, 0, sunAltDeg),
        milkyWay: 1 - smooth(-18, -10, sunAltDeg),
    };
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
export const lookName = (l: Look): string => (l.alt >= 70 ? 'up' : POINTS[Math.round(norm360(l.az) / 45) % 8]);

const PLACES: Record<Place, string> = { default: 'Paris', pin: 'your pin', mine: 'your location' };
export const skyNote = (look: Look, place: Place, sunAltDeg: number): string =>
    `Looking ${lookName(look)} from ${PLACES[place]}${sunAltDeg > 0 ? '\nDaylight hides the stars' : ''}`;

// How long until something under the horizon comes up, from where it is now (the sky's turn alone: a planet moves too
// little in a day to matter). null when it never does at this latitude.
export function riseInMs(p: AltAz, latDeg: number): number | null {
    const h = p.alt * RAD, a = p.az * RAD, f = latDeg * RAD;
    const dec = Math.asin(clamp(Math.sin(f) * Math.sin(h) + Math.cos(f) * Math.cos(h) * Math.cos(a), -1, 1));
    const hourAngle = Math.atan2(-Math.sin(a) * Math.cos(h), Math.sin(h) * Math.cos(f) - Math.cos(h) * Math.sin(f) * Math.cos(a));
    const cosRise = -Math.tan(f) * Math.tan(dec);
    if (Math.abs(cosRise) > 1) return null;
    const turns = (-Math.acos(cosRise) - hourAngle) / (2 * Math.PI);
    return (turns - Math.floor(turns)) * SIDEREAL_DAY_MS;
}

export function riseText(ms: number | null): string {
    if (ms === null) return 'does not rise here today';
    const min = Math.max(5, Math.round(ms / 300_000) * 5);
    const h = Math.floor(min / 60), m = min % 60;
    return h === 0 ? `rises in ${m} min` : m === 0 ? `rises in ${h} h` : `rises in ${h} h ${m} min`;
}
