// The Instrument's stage (/cosmos?gl=1): the same scene seen from straight above the ecliptic with the vernal equinox
// at the top, longitudes running counter-clockwise (clockwise when the Earth is mirrored) and the ring laid exactly on
// the ring the layer asks for, so it lands where the flat dial was. Pure: the renderer blends towards it.
import { slerp } from '../lib/skyCamera';
import type { CameraPose } from '../lib/skyCamera';
import { framingAt } from '../lib/skyFraming';
import type { Framing } from '../lib/skyFraming';
import type { Rect } from '../lib/skyOverlayModel';
import { RingKind } from '../lib/skyRing';
import { dot, normalize } from '../lib/vec';
import type { Vec3 } from '../lib/vec';
import type { SymbolKey } from './instrument/model';

export interface Stage {
    ring: { cx: number; cy: number; r: number };   // where the ecliptic ring goes, CSS px
    rects: Rect[];                                 // the layer's text and controls: the ring and names give way there
    arc: number | null;                            // the calendar arc α in degrees; null in the Null Interval
    countdown: string | null;                      // in the Null Interval: the time left to the equinox, short
    focus: SymbolKey | null;                       // the symbol whose marks stay bright
    pin: { lat: number; lon: number } | null;      // the observer's location, once the layer has one
}

export const STAGE_MS = 1200;                      // the move to the stage and back

const TOP: CameraPose = { eyeDir: [0, 0, 1], up: [1, 0, 0] };

export function stagePose(from: CameraPose, m: number): CameraPose {
    if (m <= 0) return from;
    const eyeDir = slerp(from.eyeDir, TOP.eyeDir, m);
    const up = slerp(from.up, TOP.up, m);
    const along = dot(up, eyeDir);
    const flat: Vec3 = [up[0] - along * eyeDir[0], up[1] - along * eyeDir[1], up[2] - along * eyeDir[2]];
    return { eyeDir, up: Math.hypot(...flat) > 1e-9 ? normalize(flat) : TOP.up };
}

// Seen from straight above, a ring of R Earth radii is R × ppu CSS px: that sets the Earth's size, and the Earth is the
// ring's centre.
export function stageFraming(f: Framing, ring: Stage['ring'], w: number, h: number, m: number): Framing {
    if (m <= 0) return f;
    const lerp = (a: number, b: number) => a + (b - a) * m;
    const cx = lerp(f.cx, ring.cx);
    return {
        ...framingAt(w, h, 90, lerp(f.ppu, ring.r / f.ringRadius), lerp(f.cy, ring.cy)),
        cx, rz: lerp(f.rz, ring.r), shiftX: (2 * cx) / w - 1,
    };
}

export const gapDeg = (arc: number | null, sunLon: number): number | null =>
    arc === null ? null : ((((arc - sunLon + 540) % 360) + 360) % 360) - 180;

const GOLD: Vec3 = [1.0, 0.55, 0.2];                // linear light: tone mapped it reads as the Sun's #ffce8a
const HAIR: Vec3 = [0.745, 0.804, 1.0];            // the ring's colour
const MOON_WHITE: Vec3 = [0.91, 0.925, 0.96];
const on = (r: number, deg: number): Vec3 => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180), 0];

// Hairline instances (lib/skyRing.ts layout) on the unit ring: the calendar arc from the equinox to α, a segment a
// degree; then VE SS AE WS, α's end tick and, when asked (ρ focused), the observer's meridian. Their kind is the Moon
// ring's, which takes its own scale and no sector tint.
export function stageMarks(arc: number | null, meridian: number | null): { arc: Float32Array<ArrayBuffer>; ticks: Float32Array<ArrayBuffer> } {
    const row = (out: number[], a: Vec3, b: Vec3, rgb: Vec3, alpha: number, lon: number) =>
        out.push(a[0], a[1], a[2], b[0], b[1], b[2], rgb[0], rgb[1], rgb[2], alpha, lon, RingKind.Moon);
    const swept: number[] = [];
    for (let i = 0; arc !== null && i < Math.ceil(arc); i++) {
        const to = Math.min(i + 1, arc);
        row(swept, on(1, i), on(1, to), GOLD, 0.85, i);
    }
    const ticks: number[] = [];
    for (const lon of [0, 90, 180, 270]) row(ticks, on(0.955, lon), on(1.045, lon), HAIR, 0.5, lon);
    if (arc !== null) row(ticks, on(0.94, arc), on(1.06, arc), GOLD, 0.9, arc);
    if (meridian !== null) row(ticks, on(0.45, meridian), on(0.97, meridian), MOON_WHITE, 0.45, meridian);
    return { arc: new Float32Array(swept), ticks: new Float32Array(ticks) };
}
