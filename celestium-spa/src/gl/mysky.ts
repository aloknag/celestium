// My Sky for one frame: the horizon frame at the pin, the camera, where the Sun, the Moon and the planets stand from there,
// and what the scene and the labels draw. Everything on the sky is placed round the observer at the origin.
import { glareDim, distanceToRects } from '../lib/skyOverlayModel';
import type { Rect } from '../lib/skyOverlayModel';
import { altAz, horizonDir, horizonFrame, topocentric } from '../lib/skyHorizon';
import type { Horizon } from '../lib/skyHorizon';
import { daylight, skyFov, skyView, toScreen } from '../lib/skyMySky';
import type { Daylight, Look } from '../lib/skyMySky';
import type { View } from '../lib/skyCamera';
import { edgeBeyond } from '../lib/skyEdgeMarkers';
import { EDGE_MARGIN, maskAlpha } from '../lib/skyMask';
import type { MoonState } from '../lib/skyGl';
import { moonGlyph } from '../lib/skyMoonGlyph';
import type { MoonGlyph } from '../lib/skyMoonGlyph';
import { planetLook } from '../lib/skyPlanetLook';
import type { PlanetName, PlanetPos } from '../lib/skyPlanets';
import type { SectorLabel } from '../lib/skyRing';
import { dot, normalize } from '../lib/vec';
import type { Mat3, Vec3 } from '../lib/vec';
import type { PlanetFrame } from './planets';
import { planetDraws, planetLabels } from './planets';
import type { PlanetDraw } from './scene';
import type { LabelView, PlanetLabelView } from './labels';

export const SKY_RADIUS = 20;          // the ecliptic round the viewer, scene units
export const SKY_TICK = 0.4;           // its ticks, against the dial's
const MOON_AT = 10, SUN_AT = 10, PLANET_AT = 15;
const SUN_CORE = 0.075;                // the Sun glyph's core, of its half size (shaders/sun.ts)
const GLARE = 0.9;
const MOVE_PX = 0.5;
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const RAD = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const eclipticDir = (lon: number, lat: number): Vec3 => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const times = (v: Vec3, s: number): Vec3 => [v[0] * s, v[1] * s, v[2] * s];

export interface MySkyInput {
    w: number; h: number;
    rects: Rect[];                       // overlay text and controls, the words included
    earth: Mat3;                         // Earth-fixed to scene, the orientation the scene draws with
    lat: number; lon: number;
    look: Look;
    sunDir: Vec3;                        // scene frame
    moon: MoonState;
    planets: PlanetPos[];
    elong: number;                       // the Moon's elongation, degrees: its label's phase
    names: SectorLabel[];                // the 13 sectors
    highlight: { name: PlanetName; level: number } | null;
}

export interface Placement { alt: number; az: number; x: number; y: number; v: boolean }      // v: above the horizon and on screen

export interface MySkyFrame {
    view: View;
    horizon: Horizon;
    light: Daylight;
    sun: Placement & { pos: Vec3; half: number; glow: number; dim: number };
    moon: Placement & { pos: Vec3; r: number; radius: number; half: number; up: boolean; glyph: MoonGlyph };
    planets: PlanetFrame[];
    draws: PlanetDraw[];
    views: PlanetLabelView[];
    anchors: NonNullable<LabelView['anchors']>;
    compass: NonNullable<LabelView['compass']>;
}

// The planets' screen data, redone only once one has moved half a pixel, so the labels' placement can be reused
// (as the Earth views do, gl/planets.ts).
export class MySkyLayer {
    private seen: { at: number[]; ps: PlanetPos[]; rects: Rect[]; w: number; h: number; name: PlanetName | null; level: number } | null = null;
    private planets: PlanetFrame[] = [];
    private draws: PlanetDraw[] = [];
    private views: PlanetLabelView[] = [];

    frame(i: MySkyInput): MySkyFrame {
        const { w, h } = i;
        const hz = horizonFrame(i.earth, i.lat, i.lon);
        const view = skyView(hz, i.look, w, h);
        const { focalPx } = skyFov(w, h);
        const place = (dir: Vec3): Placement => {
            const a = altAz(hz, dir), s = toScreen(view, dir, w, h);
            return { alt: a.alt, az: a.az, x: s.x, y: s.y, v: a.alt > 0 && s.front && s.x >= 0 && s.x <= w && s.y >= 0 && s.y <= h };
        };
        // The Sun and Moon are drawn larger than they are, in screen sizes.
        const small = Math.min(w, h);
        const sunCore = clamp(small * 0.016, 8, 13);
        const sunPlace = place(i.sunDir);
        const glow = 0.5 * sunCore / SUN_CORE;
        const sunDim = glareDim(distanceToRects(sunPlace.x, sunPlace.y, i.rects), glow);
        // depth along the view: a quad facing the screen at that depth keeps its size in pixels wherever it is
        const depth = (dir: Vec3, at: number) => Math.max(0.1, at * dot(dir, view.fwd));
        const sun = { ...sunPlace, pos: times(i.sunDir, SUN_AT), half: (depth(i.sunDir, SUN_AT) * sunCore) / focalPx / SUN_CORE, glow, dim: sunDim };

        const moonDir = topocentric(i.moon.dir, i.moon.distKm, hz.up);
        const moonPlace = place(moonDir);
        const moonPx = clamp(small * 0.022, 10, 18);
        const toSun = normalize([i.sunDir[0] - moonDir[0] * dot(i.sunDir, moonDir), i.sunDir[1] - moonDir[1] * dot(i.sunDir, moonDir), i.sunDir[2] - moonDir[2] * dot(i.sunDir, moonDir)]);
        const moonRadius = (depth(moonDir, MOON_AT) * moonPx) / focalPx;
        const moon = {
            ...moonPlace, pos: times(moonDir, MOON_AT), r: moonPx, radius: moonRadius, half: 1.2 * moonRadius, up: moonPlace.alt > 0,
            glyph: { ...moonGlyph(i.elong, 0), litRight: dot(toSun, view.right) > 0 },       // the lit side as it stands on this screen
        };

        // The constellation names stand just north of the ecliptic, the planets' names just south of it.
        const stepFrom = (dir: Vec3, lift: number, s: { x: number; y: number }) => {
            const t = toScreen(view, normalize([dir[0], dir[1], dir[2] + lift]), w, h);
            const len = Math.hypot(t.x - s.x, t.y - s.y);
            return len > 1e-6 ? { dx: (t.x - s.x) / len, dy: (t.y - s.y) / len } : { dx: 0, dy: -Math.sign(lift) };
        };
        const anchors = i.names.map(n => {
            const dir = eclipticDir(n.lonMid, 0);
            const s = toScreen(view, dir, w, h);
            return { x: s.x, y: s.y, ...stepFrom(dir, 0.05, s), hidden: !s.front || altAz(hz, dir).alt < 1 };
        });
        const compass = POINTS.map((text, k) => {
            const s = toScreen(view, horizonDir(hz, 0, k * 45), w, h);
            return { text, x: s.x, y: s.y + 11, strong: k % 2 === 0, hidden: !s.front };
        });

        this.update(i, hz, view, sun, stepFrom);
        return { view, horizon: hz, light: daylight(sun.alt), sun, moon, planets: this.planets, draws: this.draws, views: this.views, anchors, compass };
    }

    private update(i: MySkyInput, hz: Horizon, view: View, sun: MySkyFrame['sun'],
        stepFrom: (dir: Vec3, lift: number, s: { x: number; y: number }) => { dx: number; dy: number }): void {
        const { w, h } = i;
        const dirs = i.planets.map(p => eclipticDir(p.lon, p.lat));
        const at: number[] = [sun.x, sun.y, sun.alt * 10];
        for (const d of dirs) { const s = toScreen(view, d, w, h); at.push(s.x, s.y, altAz(hz, d).alt > 0 ? 1e4 : 0); }
        const name = i.highlight?.name ?? null, level = i.highlight?.level ?? 0;
        const was = this.seen;
        if (was && was.ps === i.planets && was.rects === i.rects && was.w === w && was.h === h && was.name === name && was.level === level
            && was.at.every((v, k) => Math.abs(v - at[k]) <= MOVE_PX)) return;
        this.planets = i.planets.map((p, k): PlanetFrame => {
            const dir = dirs[k];
            const a = altAz(hz, dir), s = toScreen(view, dir, w, h);
            const up = a.alt > 0;
            let { x, y } = s;
            let edge = up && s.front ? edgeBeyond(x, y, w, h, EDGE_MARGIN) : null;
            if (up && !s.front) {                            // behind: point round the nearer way
                const right = dot(dir, view.right) >= 0;
                edge = right ? 'right' : 'left';
                x = right ? w + 100 : -100;
                y = clamp(h / 2 - dot(dir, view.up) * (h / 2), 0, h);
            }
            const look = planetLook(p.mag);
            const mask = up && s.front ? maskAlpha(x, y, w, h, i.rects) : 0;
            const forced = i.highlight?.name === p.name;
            return {
                name: p.name, mag: p.mag, lon: p.lon, pos: times(dir, PLANET_AT), x, y, ...stepFrom(dir, -0.05, s),
                far: 0, mask, look, gain: look.gain * mask, hi: forced && i.highlight ? i.highlight.level * mask : 0,
                forced, behindEarth: !up, inGlare: sun.alt > 0 && Math.hypot(x - sun.x, y - sun.y) < GLARE * sun.glow, edge,
            };
        });
        this.draws = planetDraws(this.planets);
        this.views = planetLabels(this.planets);
        this.seen = { at, ps: i.planets, rects: i.rects, w, h, name, level };
    }
}
