// Where the scene sits on the screen. The Earth is the hero, so the ring is as wide as the layout allows
// (80-86 % of a desktop viewport, cropped by the sides of a phone) and the Earth as large as the ring
// ratio gives; the whole thing is then fitted vertically between the overlay's text blocks and moved up
// or down to clear them. The fit follows the ring's apparent tilt, so tipping the camera (or the Earth's
// own axial tilt in Stand) zooms smoothly instead of running the ring over the sentence.
//
// Everything is closed form: a ring of radius r seen from elevation e at distance d projects to
//   x = f·r·sin t / (d − r·cos t·cos e),  y = f·r·cos t·sin e / (d − r·cos t·cos e)   (f in px, y down)
// relative to the Earth's own position, independent of the camera's heading.
import { SPEC } from './skyLayout';
import { overlayClass, overlayRects, pointInRects } from './skyOverlayModel';
import type { OverlayClass, Rect } from './skyOverlayModel';
import { cross, normalize } from './vec';
import type { Vec3 } from './vec';

const RAD = Math.PI / 180;

export const FOV_Y_DEG = 26;           // a mild lens: depth without the wide-angle stretch, and a ring that still fits under the sentence
export const DEFAULT_PITCH_DEG = 31;   // elevation above the ecliptic at rest: a wide ellipse (aspect ~0.52), familiar globe
export const SWAY_PITCH_DEG = 2;       // the idle breathing tips the camera by up to this much either way
export const FIT_PITCH_DEG = DEFAULT_PITCH_DEG + SWAY_PITCH_DEG;   // the composition is fitted for the top of the sway, so it never zooms with it
export const PITCH_MIN_DEG = 18;       // Cosmos
export const PITCH_MID_DEG = 60;       // a mid tilt
export const PITCH_DIAL_DEG = 90;      // the flat clock face

// Ring radius in Earth radii. The Moon ring sits inside it, well clear of the Earth (radius 1).
export const RING_RATIO: Record<OverlayClass, number> = { desktop: 3.2, phone: 2.6, short: 2.8 };
export const MOON_RING_SHARE: Record<OverlayClass, number> = { desktop: 0.55, phone: 0.62, short: 0.58 };

export const LABEL_GAP_PX = 26;               // label centres: a box keeps ≥ 14 px off the ring, plus half its height

export interface Framing {
    fovYDeg: number;
    distance: number;       // camera distance in Earth radii
    near: number;
    far: number;
    ringRadius: number;
    moonRingRadius: number;
    ppu: number;            // Earth radius in CSS px at the Earth's own depth
    cx: number;             // where the Earth is on screen, CSS px
    cy: number;
    rz: number;             // ring semi-major axis in CSS px (the old dial radius: gradients and vignette scale with it)
    shiftX: number;         // NDC offset that puts the origin on (cx, cy)
    shiftY: number;
    cls: OverlayClass;
}

type Pt = [number, number];

function circleOffsets(elevRad: number, ppu: number, fPx: number, r: number, n: number): Pt[] {
    const d = fPx / ppu, ce = Math.cos(elevRad), se = Math.sin(elevRad);
    const out: Pt[] = [];
    for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
        const depth = d - r * c * ce;
        out.push([(fPx * r * s) / depth, (fPx * r * c * se) / depth]);
    }
    return out;
}

// A camera as the framing needs it: where it looks from (unit vector from the Earth) and its up. Float is
// heading-locked, so the ring is a plain ellipse; Stand and the Dial are Earth-fixed and the ring arrives
// rolled and tilted by the Earth's axial tilt, so the framing works from the camera itself.
export interface FramingPose { eyeDir: Vec3; up: Vec3 }

const floatPose = (elevDeg: number): FramingPose => {
    const e = Math.min(90, Math.max(8, elevDeg)) * RAD;
    return { eyeDir: [Math.cos(e), 0, Math.sin(e)], up: [-Math.sin(e), 0, Math.cos(e)] };
};

// Screen offsets (CSS px, y down) from the Earth's own position of a ring of radius r in the ecliptic plane,
// camera at distance fPx/ppu. Same maths as buildView: depth = distance - P.eyeDir, x = P.right, y = -P.up.
function ringOffsetsFor(pose: FramingPose, ppu: number, fPx: number, r: number, n: number): Pt[] {
    const E = pose.eyeDir, up = pose.up;
    const right = normalize(cross([-E[0], -E[1], -E[2]], up));
    const d = fPx / ppu;
    const out: Pt[] = [];
    for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI, px = r * Math.cos(a), py = r * Math.sin(a);
        const depth = d - (px * E[0] + py * E[1]);
        out.push([(fPx * (px * right[0] + py * right[1])) / depth, (-fPx * (px * up[0] + py * up[1])) / depth]);
    }
    return out;
}

// Absolute screen points (CSS px) of a circle of radius r (Earth radii) in the ecliptic plane, for any camera.
export function projectCircleFor(f: Framing, pose: FramingPose, r: number, n = 180): Pt[] {
    const fPx = f.distance * f.ppu;
    return ringOffsetsFor(pose, f.ppu, fPx, r, n).map(([x, y]) => [f.cx + x, f.cy + y]);
}

// Absolute screen points (CSS px) of a circle of radius r (Earth radii) in the ecliptic plane.
export function projectCircle(f: Framing, elevDeg: number, r: number, n = 180): Pt[] {
    const fPx = f.distance * f.ppu;
    return circleOffsets(Math.min(90, Math.max(8, elevDeg)) * RAD, f.ppu, fPx, r, n).map(([x, y]) => [f.cx + x, f.cy + y]);
}

export function framingMetrics(f: Framing, elevDeg: number, w: number, h: number): {
    ringMajorFrac: number; earthDiamFrac: number; earthDiamPx: number; ringSemiMajorPx: number; moonRingSemiMajorPx: number; ringMajorPx: number; ringHeightFrac: number;
} {
    const semi = (r: number) => Math.max(...projectCircle(f, elevDeg, r, 360).map(([x]) => Math.abs(x - f.cx)));
    const ys = projectCircle(f, elevDeg, f.ringRadius, 360).map(([, y]) => y);
    return {
        ringMajorFrac: (2 * semi(f.ringRadius)) / w,
        ringMajorPx: 2 * semi(f.ringRadius),
        earthDiamPx: 2 * f.ppu,
        earthDiamFrac: (2 * f.ppu) / w,
        ringSemiMajorPx: semi(f.ringRadius),
        moonRingSemiMajorPx: semi(f.moonRingRadius),
        ringHeightFrac: (Math.max(...ys) - Math.min(...ys)) / h,
    };
}

const TOP_MARGIN = 8, BOTTOM_MARGIN = 8, RING_CLEAR = 5, LABEL_CLEAR = 4;

// A vertical position for the Earth such that no ring or label point lands in a text rectangle and the
// visible part of the ring stays on screen; the one closest to `prefer`, or null.
function solveCy(cx: number, w: number, h: number, ring: Pt[], labels: Pt[], rects: Rect[], prefer: number): number | null {
    const pts = [...ring.map(([x, y]) => ({ x: cx + x, dy: y, m: RING_CLEAR })), ...labels.map(([x, y]) => ({ x: cx + x, dy: y, m: LABEL_CLEAR }))]
        .filter(p => p.x >= 0 && p.x <= w);
    if (pts.length === 0) return prefer;
    const lo = TOP_MARGIN - Math.min(...pts.map(p => p.dy));
    const hi = h - BOTTOM_MARGIN - Math.max(...pts.map(p => p.dy));
    if (lo > hi) return null;
    const start = Math.min(hi, Math.max(lo, prefer));
    for (let k = 0; k <= Math.ceil((hi - lo) / 3); k++) {
        for (const cy of k === 0 ? [start] : [start - 3 * k, start + 3 * k]) {
            if (cy < lo || cy > hi) continue;
            if (!pts.some(p => pointInRects(p.x, cy + p.dy, rects, p.m))) return cy;
        }
    }
    return null;
}

// The search: shrink the Earth until the ring fits the width rule and a vertical position exists that keeps
// the ring and its labels clear of the text. Returns the Earth's size and vertical position.
function fit(w: number, h: number, pose: FramingPose): { ppu: number; cy: number } {
    const cls = overlayClass(w, h);
    const R = RING_RATIO[cls];
    const rects = overlayRects(w, h);
    const fPx = (h / 2) / Math.tan((FOV_Y_DEG * RAD) / 2);
    const cx = cls === 'short' ? (SPEC.corner.right + w) / 2 : w / 2;        // short window: right of the readout
    let ppu = cls === 'phone' ? 0.25 * w : cls === 'short' ? 0.21 * h : 0.13 * w; // Earth radius: 50 % / 42 % of the height / 26 % of the width
    const prefer = h * (cls === 'phone' ? 0.47 : 0.45);
    let cy = h / 2;
    for (let i = 0; i < 240; i++) {
        const ring = ringOffsetsFor(pose, ppu, fPx, R, 360);        // dense enough that a rectangle's corner cannot hide between two samples
        const labels = ringOffsetsFor(pose, ppu, fPx, R + LABEL_GAP_PX / ppu, 360);
        const moon = ringOffsetsFor(pose, ppu, fPx, R * MOON_RING_SHARE[cls], 72);
        const maxDx = Math.max(...ring.map(p => Math.abs(p[0])));
        const moonDx = Math.max(...moon.map(p => Math.abs(p[0])));
        const fitsX = cls === 'desktop' ? maxDx <= 0.43 * w
            : cls === 'short' ? cx - maxDx >= SPEC.corner.right + 12 && cx + maxDx <= w - 8
            : moonDx <= 0.45 * w;
        if (fitsX) {
            const solved = solveCy(cx, w, h, ring, labels, rects, prefer);
            if (solved !== null) { cy = solved; break; }
        }
        ppu *= 0.985;
    }
    return { ppu, cy };
}

// The full framing for a given Earth size and position (what fit() found, or an interpolation of it).
export function framingAtPose(w: number, h: number, pose: FramingPose, ppu: number, cy: number): Framing {
    const cls = overlayClass(w, h);
    const R = RING_RATIO[cls];
    const fPx = (h / 2) / Math.tan((FOV_Y_DEG * RAD) / 2);
    const cx = cls === 'short' ? (SPEC.corner.right + w) / 2 : w / 2;
    const distance = fPx / ppu;
    const semiMajor = Math.max(...ringOffsetsFor(pose, ppu, fPx, R, 144).map(p => Math.abs(p[0])));
    return {
        fovYDeg: FOV_Y_DEG,
        distance,
        near: Math.max(0.3, distance - 2.6 * R),
        far: distance + 2.6 * R,
        ringRadius: R,
        moonRingRadius: R * MOON_RING_SHARE[cls],
        ppu, cx, cy, rz: semiMajor,
        shiftX: (2 * cx) / w - 1,
        shiftY: 1 - (2 * cy) / h,
        cls,
    };
}

export function framingAt(w: number, h: number, elevDeg: number, ppu: number, cy: number): Framing {
    return framingAtPose(w, h, floatPose(elevDeg), ppu, cy);
}

// The framing for any camera pose: Float, Stand, the Dial or anything in between.
export function framingFor(w: number, h: number, pose: FramingPose): Framing {
    const { ppu, cy } = fit(w, h, pose);
    return framingAtPose(w, h, pose, ppu, cy);
}

export function framing(w: number, h: number, elevDeg: number = FIT_PITCH_DEG): Framing {
    return framingFor(w, h, floatPose(elevDeg));
}

// Per-frame framing: the search runs once per whole degree (and is remembered), and a tilt in between is a
// linear blend of its two neighbours, so a drag or the idle sway costs two lookups and moves smoothly.
const solved = new Map<string, { ppu: number; cy: number }>();
function solvedAt(w: number, h: number, deg: number): { ppu: number; cy: number } {
    const key = `${w}x${h}@${deg}`;
    let v = solved.get(key);
    if (!v) {
        if (solved.size > 600) solved.clear();
        v = fit(w, h, floatPose(deg));
        solved.set(key, v);
    }
    return v;
}

export function framingSmooth(w: number, h: number, elevDeg: number): Framing {
    const e = Math.min(PITCH_DIAL_DEG, Math.max(PITCH_MIN_DEG, elevDeg));
    const lo = Math.floor(e), hi = Math.min(PITCH_DIAL_DEG, lo + 1), t = e - lo;
    const a = solvedAt(w, h, lo), b = t > 0 ? solvedAt(w, h, hi) : a;
    return framingAt(w, h, e, a.ppu + (b.ppu - a.ppu) * t, a.cy + (b.cy - a.cy) * t);
}
