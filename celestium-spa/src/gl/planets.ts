// The planets for one frame: where each is on the screen, how it looks and what can be shown, as plain functions of the
// camera and the ephemeris, so the scene (the discs) and the labels (the names) read the same numbers. Planets sit on the
// ecliptic ring at their true longitude, projected like the Sun, so a mirrored Earth, Stand, Float and Dial all just work.
import { project } from '../lib/mat4';
import type { Mat4 } from '../lib/mat4';
import { EDGE_MARGIN, maskAlpha } from '../lib/skyMask';
import type { Rect } from '../lib/skyOverlayModel';
import { PLANET_TINT, planetLabelPriority, planetLook } from '../lib/skyPlanetLook';
import type { PlanetLook } from '../lib/skyPlanetLook';
import { planetDir } from '../lib/skyPlanets';
import type { PlanetName, PlanetPos } from '../lib/skyPlanets';
import type { Vec3 } from '../lib/vec';
import { edgeBeyond } from '../lib/skyEdgeMarkers';
import type { Edge } from '../lib/skyEdgeMarkers';
import type { PlanetLabelView } from './labels';
import type { PlanetDraw } from './scene';
import { PLANET_RING_PX } from './shaders/planets';

export interface PlanetEnv {
    vp: Mat4; eye: Vec3;
    dist: number;                                        // camera distance to the Earth, Earth radii
    R: number;                                           // ring radius, Earth radii
    w: number; h: number;                                // CSS px
    rects: Rect[];                                       // overlay text and controls
    earth: { x: number; y: number; r: number };          // CSS px
    sun: { x: number; y: number; glow: number };        // CSS px: the Sun's glow disc
    reveal: number;                                      // 0..1: the ignition draws the ring, and with it the planets
    highlight: { name: PlanetName; level: number } | null;
}

export interface PlanetFrame {
    name: PlanetName;
    mag: number;
    lon: number;                 // ecliptic longitude, degrees
    pos: Vec3;                   // scene position, on the ring
    x: number; y: number;        // CSS px
    dx: number; dy: number;      // unit vector toward the inside of the ring, on screen
    far: number;                 // 0 on the near side .. 1 on the far side
    mask: number;                // 0..1: the ring's own fade by text and the screen edge, where the planet is
    look: PlanetLook;
    gain: number;                // the disc's brightness after the ignition, the fade by text or an edge and the far side
    hi: number;                  // the Menu's highlight, 0..1
    forced: boolean;             // this is the highlighted one
    behindEarth: boolean;
    inGlare: boolean;            // inside the Sun's glow
    edge: Edge | null;           // the screen edge it is beyond (a phone crops the ring at the sides in every view)
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const GLARE = 0.9;               // of the Sun's glow radius
const MASK_NAME = 0.6;           // a name shows only where the ring itself is at least this drawn

export function planetFrames(ps: PlanetPos[], e: PlanetEnv): PlanetFrame[] {
    return ps.map((p): PlanetFrame => {
        const dir = planetDir(p.lon);
        const pos: Vec3 = [dir[0] * e.R, dir[1] * e.R, 0];
        const a = project(e.vp, pos, e.w, e.h);
        const b = project(e.vp, [pos[0] * 0.95, pos[1] * 0.95, 0], e.w, e.h);
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const look = planetLook(p.mag);
        const mask = maskAlpha(a.x, a.y, e.w, e.h, e.rects);
        const far = clamp01((a.w - (e.dist - e.R)) / (2 * e.R));
        const forced = e.highlight?.name === p.name;
        const eyeDist = Math.hypot(e.eye[0] - pos[0], e.eye[1] - pos[1], e.eye[2] - pos[2]);
        return {
            name: p.name, mag: p.mag, lon: p.lon, pos, x: a.x, y: a.y,
            dx: len > 1e-6 ? (b.x - a.x) / len : 0, dy: len > 1e-6 ? (b.y - a.y) / len : 1,
            far, mask, look,
            gain: look.gain * e.reveal * mask * (1 - 0.3 * far),
            hi: forced && e.highlight ? e.highlight.level * mask : 0,
            forced,
            behindEarth: eyeDist > e.dist && Math.hypot(a.x - e.earth.x, a.y - e.earth.y) < e.earth.r + look.core,
            inGlare: Math.hypot(a.x - e.sun.x, a.y - e.sun.y) < GLARE * e.sun.glow,
            edge: edgeBeyond(a.x, a.y, e.w, e.h, EDGE_MARGIN),
        };
    });
}

// What the scene draws: the planets with any light to show.
export function planetDraws(fs: PlanetFrame[]): PlanetDraw[] {
    return fs.filter(f => f.gain > 0.004 || f.hi > 0.004).map(f => ({
        pos: f.pos, tint: PLANET_TINT[f.name], gain: f.gain, coreCss: f.look.core, halo: f.look.halo, hi: f.hi,
    }));
}

// A name's colour: the planet's tint, pulled most of the way to the labels' pale blue-white so the five sit with the others.
const LABEL_COLOR = Object.fromEntries((Object.keys(PLANET_TINT) as PlanetName[]).map(n => {
    const [r, g, b] = PLANET_TINT[n].map(c => Math.round(255 * Math.pow(c, 1 / 2.2)));
    return [n, `rgba(${Math.round((r + 226) / 2)},${Math.round((g + 232) / 2)},${Math.round((b + 245) / 2)},0.86)`];
})) as Record<PlanetName, string>;

// What the labels draw: all five (a name that cannot be shown says why), the highlighted one with its ring cleared.
export function planetLabels(fs: PlanetFrame[]): PlanetLabelView[] {
    return fs.map(f => ({
        name: f.name.toUpperCase(),
        color: LABEL_COLOR[f.name],
        x: f.x, y: f.y,
        r: f.forced ? PLANET_RING_PX + 2 : f.look.core + 2 + 6 * f.look.halo,
        dx: f.dx, dy: f.dy, far: f.far,
        priority: planetLabelPriority(f.mag, f.forced),
        forced: f.forced,
        edge: f.edge !== null && f.mask < MASK_NAME ? f.edge : null,         // the ring is faded away at the screen edge: the name stands there as a marker
        blocked: f.behindEarth || (f.mask < MASK_NAME && f.edge === null),            // faded by text, away from an edge: no name
        inGlare: f.inGlare,
    }));
}
