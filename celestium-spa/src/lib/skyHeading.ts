// Which way the Float camera faces. It is inertial (stars fixed), so the heading is chosen once, from the
// Sun's longitude, and kept. The rule, in this order:
//   1. the Earth is at least 55 % lit as seen from the camera (the camera sits on the Sun's side),
//   2. the Sun is on screen with its glow clear of the overlay text,
//   3. among what is left, the Milky Way band passes behind the Earth (the view axis is as close to the
//      galactic plane as possible), ties going to the Sun on the right-front.
// In MONTH and YEAR the heading stays the same: the camera is inertial so the Sun and Moon visibly walk
// along the ring. A Sun-tied heading would pin the Sun to the screen and make the stars turn instead.
import { FIT_PITCH_DEG, framing } from './skyFraming';
import type { Framing } from './skyFraming';
import { overlayRects, overlayVersion, pointInRects } from './skyOverlayModel';
import { galacticToScene } from './skyGl';
import { skyAt } from './sky';
import { mat3Apply, mat3Transpose } from './vec';
import type { Mat3 } from './vec';

const RAD = Math.PI / 180;
const LIT_MIN = 0.55;
const SUN_GLOW_R = 0.5;          // Earth radii: where the Sun's glow has faded to nothing
const PREFERRED_AZ = 50;         // degrees: Sun to the right of the camera and a little beyond the Earth

export interface HeadingInput {
    sunLonDeg: number;
    w: number;
    h: number;
    elevDeg?: number;
    sceneToGal: Mat3;            // transpose of skyGl.galacticToScene(date)
    mirror?: boolean;            // the projection is mirrored (Menu: Earth, Mirrored)
    keepYawDeg?: number;         // the current heading: kept as is while it still passes the rules above
}

export interface Heading {
    yawDeg: number;              // camera azimuth in the ecliptic frame
    sunAzDeg: number;            // the Sun's azimuth relative to the camera, (-180, 180]
    lit: number;                 // fraction of the visible Earth that is lit, 0..1
    bandLatDeg: number;          // galactic latitude of the view axis
    sunOnScreen: boolean;
}

const wrap = (x: number) => ((x + 540) % 360) - 180;

// The framing depends on the layout, not on the day: a year of headings (milkyWayYearFraction) solves it once.
const framings = new Map<string, Framing>();
function framingOnce(w: number, h: number, elev: number): Framing {
    const key = `${w}x${h}@${elev}/${overlayVersion()}`;
    let f = framings.get(key);
    if (!f) { f = framing(w, h, elev); framings.set(key, f); }
    return f;
}

export function chooseFloatYaw(i: HeadingInput): Heading {
    const elev = i.elevDeg ?? FIT_PITCH_DEG;
    const e = elev * RAD;
    const f = framingOnce(i.w, i.h, elev);
    const fPx = f.distance * f.ppu;
    const rects = overlayRects(i.w, i.h);
    const side = i.mirror ? -1 : 1;                           // a mirrored projection flips x about the dial centre
    const preferred = PREFERRED_AZ * side;                    // so the Sun is wanted on the other side of the camera
    const evaluate = (yaw: number): Heading => {
        const az = wrap(i.sunLonDeg - yaw);                   // where the Sun is, seen from the camera
        const lit = (1 + Math.cos(e) * Math.cos(az * RAD)) / 2;
        const depth = f.distance - f.ringRadius * Math.cos(az * RAD) * Math.cos(e);
        const sx = f.cx + (side * fPx * f.ringRadius * Math.sin(az * RAD)) / depth;
        const sy = f.cy + (fPx * f.ringRadius * Math.cos(az * RAD) * Math.sin(e)) / depth;
        const glow = (SUN_GLOW_R * fPx) / depth;
        const onScreen = sx - glow > 4 && sx + glow < i.w - 4 && sy - glow > 4 && sy + glow < i.h - 4
            && !pointInRects(sx, sy, rects, glow);
        const look = mat3Apply(i.sceneToGal, [-Math.cos(e) * Math.cos(yaw * RAD), -Math.cos(e) * Math.sin(yaw * RAD), -Math.sin(e)]);
        const bandLat = Math.asin(Math.min(1, Math.max(-1, look[2]))) / RAD;
        return { yawDeg: yaw, sunAzDeg: az, lit, bandLatDeg: bandLat, sunOnScreen: onScreen };
    };
    const passes = (hd: Heading) => hd.lit >= LIT_MIN && hd.sunOnScreen;

    if (i.keepYawDeg !== undefined) {                         // a heading that still works is not worth turning the sky for
        const kept = evaluate(i.keepYawDeg);
        if (passes(kept)) return kept;
    }

    let best: (Heading & { score: number }) | null = null;
    let fallback: Heading | null = null;
    for (let yaw = 0; yaw < 360; yaw += 5) {
        const hd = evaluate(yaw);
        if (Math.abs(hd.sunAzDeg - preferred) < 4) fallback = hd;
        if (!passes(hd)) continue;
        const score = Math.abs(hd.bandLatDeg) + 0.01 * Math.abs(hd.sunAzDeg - preferred);   // the preference only breaks ties
        if (best === null || score < best.score) best = { ...hd, score };
    }
    if (best) { const { score, ...hd } = best; void score; return hd; }
    return fallback ?? { yawDeg: wrap(i.sunLonDeg - preferred), sunAzDeg: preferred, lit: 0.7, bandLatDeg: 90, sunOnScreen: false };
}

// Fraction of the given days on which the chosen heading puts the view axis within maxBandLatDeg of the
// galactic plane: the Milky Way is then behind the Earth.
export function milkyWayYearFraction(days: Date[], w: number, h: number, maxBandLatDeg: number): number {
    let hit = 0;
    for (const d of days) {
        const hd = chooseFloatYaw({ sunLonDeg: skyAt(d).sunLon, w, h, sceneToGal: mat3Transpose(galacticToScene(d)) });
        if (Math.abs(hd.bandLatDeg) <= maxBandLatDeg) hit++;
    }
    return hit / days.length;
}
