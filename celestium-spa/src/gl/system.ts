// System for one frame, from the live Earth view (a) towards the Sun-centred one by m (0..1): the camera, the bodies on their
// way from the ring to their orbits (the Earth leaving the middle as the Sun takes it), the orbit and sight-line hairlines,
// the planets' names and where everything is on screen. At m = 1 nothing of the Earth view is left in it.
import { buildView } from '../lib/skyCamera';
import type { View } from '../lib/skyCamera';
import { constellationSectors } from '../lib/sky';
import { project } from '../lib/mat4';
import { memoByTime } from '../lib/skyMemo';
import { planetDir, PLANET_NAMES } from '../lib/skyPlanets';
import type { PlanetName, PlanetPos } from '../lib/skyPlanets';
import { PLANET_TINT, planetLook } from '../lib/skyPlanetLook';
import { eqjToScene } from '../lib/skyGl';
import { helio, ORBIT_BODIES, orbitPoints, sightLine, squeeze, systemFit, systemFraming, systemPose } from '../lib/skySystem';
import type { SystemFit } from '../lib/skySystem';
import { rectsOverlap } from '../lib/skyOverlayModel';
import type { Rect } from '../lib/skyOverlayModel';
import { outwardCentre } from '../lib/skyLabels';
import { RING_FLOATS } from '../lib/skyRing';
import { dot, length, lonLatDeg, normalize } from '../lib/vec';
import type { Vec3 } from '../lib/vec';
import { planetLabels } from './planets';
import type { PlanetFrame } from './planets';
import type { PlanetLabelView } from './labels';
import type { PlanetDraw, SceneState } from './scene';

export const ORBIT_N = 90;
const EXTRA_MAX = 128;                     // moon orbit, sight lines and the lit sector
const RING_RGB: Vec3 = [0.745, 0.804, 1.0], AMBER: Vec3 = [1.0, 0.81, 0.54];
const PLANET_PX: Record<PlanetName, number> = { Mercury: 2.4, Venus: 3.4, Mars: 2.8, Jupiter: 5.6, Saturn: 5.0 };
const SECTORS = constellationSectors();
const RAD = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, m: number) => a + (b - a) * m;
const grow = (a: number, b: number, m: number) => Math.exp(mix(Math.log(a), Math.log(b), m));
const times = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp3 = (a: Vec3, b: Vec3, m: number): Vec3 => [mix(a[0], b[0], m), mix(a[1], b[1], m), mix(a[2], b[2], m)];

// From one place to another the short way round the middle, so nothing cuts through the Sun.
function sweep(a: Vec3, b: Vec3, m: number): Vec3 {
    const ra = Math.hypot(a[0], a[1]), rb = Math.hypot(b[0], b[1]);
    const ta = Math.atan2(a[1], a[0]), tb = Math.atan2(b[1], b[0]);
    const from = ra > 1e-6 ? ta : tb, to = rb > 1e-6 ? tb : from;
    const t = from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * m;
    const r = mix(ra, rb, m);
    return [r * Math.cos(t), r * Math.sin(t), mix(a[2], b[2], m)];
}

export interface Spot { x: number; y: number; r: number }

export interface SystemInput {
    w: number; h: number;
    a: SceneState;                          // the Earth view, where everything starts
    m: number;                              // eased
    date: Date;
    pitchDeg: number | null; yawDeg: number | null;   // null: the fitted tilt, the Earth view's azimuth
    moonDir: Vec3;
    planets: PlanetPos[];                   // geocentric, for the sight line and the labels' brightness
    globe: PlanetFrame[];                   // the planets as the Earth view draws them
    focus: PlanetName | null;
    rects: Rect[];                          // overlay text and controls
}

export interface SystemFrame {
    view: View;
    cx: number; cy: number; rz: number; ppu: number;
    fit: SystemFit; pitchDeg: number; yawDeg: number;
    earthAt: Vec3; earthK: number;
    moonPos: Vec3; moonRadius: number;
    sunPos: Vec3; sunHalf: number;
    draws: PlanetDraw[];
    lines: Float32Array<ArrayBuffer>; lineCount: number;
    views: PlanetLabelView[];
    labelRects: Rect[];                     // what the names keep off: the text and every body
    sun: Spot; earth: Spot; moon: Spot;
    spots: Array<Spot & { name: PlanetName }>;
    sight: { name: PlanetName; lon: number; points: Vec3[]; sector: [number, number] } | null;
    earthLon: number; earthAu: number;
}

export class SystemLayer {
    // one instance per orbit segment, ring units; sampled ahead of time in idle moments (else one orbit a frame)
    readonly orbits = new Float32Array(new ArrayBuffer(ORBIT_BODIES.length * ORBIT_N * RING_FLOATS * 4));
    ready = 0;
    private readonly extra = new Float32Array(new ArrayBuffer(EXTRA_MAX * RING_FLOATS * 4));
    private n = 0;
    private readonly places = memoByTime((d: Date) => {
        const f = eqjToScene(d);
        return { earth: helio('Earth', d, f), planets: PLANET_NAMES.map(name => helio(name, d, f)) };
    });
    private seen: { at: number[]; focus: PlanetName | null; w: number; rects: Rect[] } | null = null;
    private views: PlanetLabelView[] = [];
    private labelRects: Rect[] = [];

    // One more orbit, if any is missing; false once all are in.
    sample(date: Date): boolean {
        if (this.ready >= ORBIT_BODIES.length) return false;
        const body = ORBIT_BODIES[this.ready], pts = orbitPoints(body, date, ORBIT_N);
        const alpha = body === 'Earth' ? 0.24 : 0.14;
        pts.forEach((p, i) => this.put(this.orbits, this.ready * ORBIT_N + i, p, pts[(i + 1) % ORBIT_N], RING_RGB, alpha));
        this.ready++;
        return this.ready < ORBIT_BODIES.length;
    }

    private put(into: Float32Array, i: number, a: Vec3, b: Vec3, rgb: Vec3, alpha: number): void {
        into.set([a[0], a[1], a[2], b[0], b[1], b[2], rgb[0], rgb[1], rgb[2], alpha, 0, 5], i * RING_FLOATS);   // kind 5: scaled as the Moon ring
    }

    private line(a: Vec3, b: Vec3, rgb: Vec3, alpha: number): void {
        if (this.n < EXTRA_MAX && alpha > 0.002) this.put(this.extra, this.n++, a, b, rgb, alpha);
    }

    frame(i: SystemInput): SystemFrame {
        const { w, h, a, m } = i;
        this.sample(i.date);
        const fit = systemFit(w, h, i.pitchDeg);
        const fb = systemFraming(w, h, fit);
        const R = a.ringRadius, ppu = fb.ppu;
        // the camera, from the Earth view's to the System one
        const eyeA = normalize(a.eye);
        const yawDeg = i.yawDeg ?? Math.atan2(-a.up[1], -a.up[0]) / RAD;
        const pitchDeg = fit.pitchDeg;
        const pose = systemPose(pitchDeg, yawDeg);
        const eyeDir = normalize(lerp3(eyeA, pose.eyeDir, m));
        const upRaw = lerp3(a.up, pose.up, m);
        const up = normalize(plus(upRaw, times(eyeDir, -dot(upRaw, eyeDir))));
        const distance = grow(a.dist, fb.distance, m);
        const view = buildView({
            ...fb, distance, near: Math.max(0.3, distance - 2.6 * R), far: distance + 2.6 * R,
            shiftX: mix(a.shift[0], fb.shiftX, m), shiftY: mix(a.shift[1], fb.shiftY, m),
        }, { eyeDir, up }, w, h, m < 0.5 && a.mirror);

        // sizes on screen, in the System view
        const sunPx = clamp(fit.rPx * 0.034, 5, 10), earthPx = clamp(fit.rPx * 0.032, 5, 11), planetK = clamp(fit.rPx / 280, 0.75, 1.25);
        const at = this.places(i.date);
        const earthAt = sweep([0, 0, 0], times(squeeze(at.earth), R), m);
        const earthK = grow(1, earthPx / ppu, m);
        const sunPos = sweep(a.sunPos, [0, 0, 0], m);
        const moonOrbit = mix(a.moonRingRadius, (earthPx * 2.5) / ppu, m);
        const moonPos = plus(earthAt, times(i.moonDir, moonOrbit));
        const moonRadius = grow(a.moonRadius, (earthPx * 0.45) / ppu, m);
        const sunHalf = grow(a.sunHalf, sunPx / 0.075 / ppu, m);

        const spot = (p: Vec3, worldR: number): Spot => {
            const s = project(view.vp, p, w, h);
            return { x: s.x, y: s.y, r: (worldR * h) / 2 / (s.w * Math.tan((view.fovYDeg * RAD) / 2)) };
        };
        const sun = spot(sunPos, (sunHalf * 0.075));
        const earth = spot(earthAt, earthK);
        const planetAt = PLANET_NAMES.map((_, k) => sweep(times(planetDir(i.planets[k].lon), R), times(squeeze(at.planets[k]), R), m));
        const spots = PLANET_NAMES.map((name, k) => {
            const s = project(view.vp, planetAt[k], w, h);
            return { name, x: s.x, y: s.y, r: mix(planetLook(i.planets[k].mag).core, PLANET_PX[name] * planetK, m) };
        });
        const draws: PlanetDraw[] = PLANET_NAMES.map((name, k) => {
            const g = i.globe[k], look = planetLook(i.planets[k].mag);
            return {
                pos: planetAt[k], tint: PLANET_TINT[name], gain: mix(g?.gain ?? look.gain, 1.05, m), coreCss: spots[k].r,
                halo: mix(look.halo, 0.12, m), hi: i.focus === name ? m : mix(g?.hi ?? 0, 0, m),
            };
        });

        // hairlines in ring units: the Moon's orbit (the Moon ring on its way), the sight lines, the lit sector
        this.n = 0;
        const ring = (p: Vec3) => times(p, 1 / R);
        const e = ring(earthAt);
        for (let k = 0; k < 48; k++) {
            const t0 = (k / 48) * 2 * Math.PI, t1 = ((k + 1) / 48) * 2 * Math.PI, r = moonOrbit / R;
            this.line(plus(e, [r * Math.cos(t0), r * Math.sin(t0), 0]), plus(e, [r * Math.cos(t1), r * Math.sin(t1), 0]), RING_RGB, 0.09);
        }
        const fade = m * m;
        this.line(e, planetDir(lonLatDeg(a.sunDir).lon), AMBER, 0.26 * fade);          // through the Sun, to its constellation
        let sight: SystemFrame['sight'] = null;
        const k = i.focus === null ? -1 : PLANET_NAMES.indexOf(i.focus);
        if (k >= 0) {
            const lon = i.planets[k].lon;
            const points = sightLine(e, ring(planetAt[k]), lon, 16);
            const rgb = PLANET_TINT[PLANET_NAMES[k]];
            for (let j = 1; j < points.length; j++) this.line(points[j - 1], points[j], rgb, 0.7 * fade);
            const s = SECTORS.find(c => (lon - c.start + 360) % 360 < c.end - c.start) ?? SECTORS[0];
            const span = s.end - s.start, steps = Math.ceil(span / 2);
            for (let j = 0; j < steps; j++) this.line(planetDir(s.start + (span * j) / steps), planetDir(s.start + (span * (j + 1)) / steps), rgb, 0.75 * fade);
            sight = { name: PLANET_NAMES[k], lon, points, sector: [s.start, s.end] };
        }

        this.name(i, spots, earth, sun);
        const outward = lonLatDeg(at.earth);
        return {
            view, cx: mix(a.cx, fit.cx, m), cy: mix(a.cy, fit.cy, m), rz: mix(a.rz, fit.rPx, m), ppu,
            fit, pitchDeg, yawDeg, earthAt, earthK, moonPos, moonRadius, sunPos, sunHalf,
            draws, lines: this.extra, lineCount: this.n, views: this.views, labelRects: this.labelRects,
            sun, earth, moon: spot(moonPos, moonRadius), spots, sight,
            earthLon: outward.lon, earthAu: length(at.earth),
        };
    }

    // The names of the planets and the Earth, placed in the order that wins a collision: each on the first side that is free of
    // bodies, text and names already placed (the planets' outward from the Sun first; the Earth's beside it first, since at
    // opposition its outer neighbour stands right beyond it). Redone only once something moved half a pixel.
    private name(i: SystemInput, spots: Array<Spot & { name: PlanetName }>, earth: Spot, sun: Spot): void {
        const at = [...spots, earth].flatMap(s => [s.x, s.y]);
        const was = this.seen;
        if (was && was.focus === i.focus && was.w === i.w && was.rects === i.rects && at.every((v, k) => Math.abs(v - was.at[k]) <= 0.5)) return;
        this.seen = { at, focus: i.focus, w: i.w, rects: i.rects };
        const disc = (s: Spot, r: number): Rect => ({ x0: s.x - r, y0: s.y - r, x1: s.x + r, y1: s.y + r });
        this.labelRects = [...i.rects, disc(earth, earth.r), ...spots.map(s => disc(s, i.focus === s.name ? 10 : s.r))];
        const out = (s: { x: number; y: number }) => {
            const len = Math.hypot(s.x - sun.x, s.y - sun.y);
            return len > 1 ? { dx: (s.x - sun.x) / len, dy: (s.y - sun.y) / len } : { dx: 0, dy: 1 };
        };
        const taken: Rect[] = [...this.labelRects];
        const side = (v: PlanetLabelView): void => {
            const o = out(v), w = v.name.length * 6.2, beside = [{ dx: o.dy, dy: -o.dx }, { dx: -o.dy, dy: o.dx }];
            const radial = [o, { dx: -o.dx, dy: -o.dy }];
            const ways = v.name === 'EARTH' ? [...beside, ...radial] : [...radial, ...beside];
            const boxOf = (d: { dx: number; dy: number }): Rect => {
                const c = outwardCentre(v, { x: d.dx, y: d.dy }, w, 11, v.r + 7);          // as gl/labels.ts places it
                return { x0: c.x - w / 2 - 4, y0: c.y - 9, x1: c.x + w / 2 + 4, y1: c.y + 9 };      // a little roomier than the labels' own test
            };
            const way = ways.find(d => !taken.some(r => rectsOverlap(boxOf(d), r))) ?? ways[0];
            taken.push(boxOf(way));
            Object.assign(v, way);
        };
        const frames = spots.map((s, k): PlanetFrame => ({
            name: s.name, mag: i.planets[k].mag, lon: i.planets[k].lon, pos: [0, 0, 0], x: s.x, y: s.y, dx: 0, dy: 1, far: 0, mask: 1,
            look: { core: s.r, halo: 0.12, gain: 1 }, gain: 1, hi: 0, forced: i.focus === s.name, behindEarth: false, inGlare: false, edge: null,
        }));
        this.views = [...planetLabels(frames), {
            name: 'EARTH', color: 'rgba(190,214,255,0.92)', x: earth.x, y: earth.y, r: earth.r + 3, dx: 0, dy: 1, far: 0,
            priority: -1, forced: false, edge: null, blocked: false, inGlare: false,
        }];
        [...this.views].sort((a, b) => a.priority - b.priority).forEach(side);
    }
}
