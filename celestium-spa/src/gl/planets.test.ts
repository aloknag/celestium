import { describe, it, expect } from 'vitest';
import type { Mat4 } from '../lib/mat4';
import type { Rect } from '../lib/skyOverlayModel';
import { PLANET_NAMES, planetPositions } from '../lib/skyPlanets';
import type { PlanetPos } from '../lib/skyPlanets';
import { PlanetLayer, planetDraws, planetFrames, planetLabels } from './planets';
import type { PlanetEnv } from './planets';
import { PLANET_RING_PX } from './shaders/planets';

// A flat view straight down on the ecliptic: world (x, y) lands at pixel (200 + 2x, 200 - 2y) on a 400 x 400 screen, so a planet on a
// ring of radius 100 is at the screen's edge, one on a ring of 60 is 120 px from the middle, and positions can be worked out by hand.
const VP: Mat4 = [1 / 100, 0, 0, 0, 0, 1 / 100, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const at = (name: (typeof PLANET_NAMES)[number], lon: number, mag = 0): PlanetPos => ({ name, lon, lat: 0, distAu: 1, lightMin: 8.3, mag });
const env = (o: Partial<PlanetEnv> = {}): PlanetEnv => ({
    vp: VP, eye: [0, 0, 10], dist: 10, R: 60, w: 400, h: 400, rects: [],
    earth: { x: 200, y: 200, r: 40 }, sun: { x: -999, y: -999, glow: 50 }, reveal: 1, highlight: null, ...o,
});
const one = (p: PlanetPos, o: Partial<PlanetEnv> = {}) => planetFrames([p], env(o))[0];

describe('planetFrames', () => {
    it('puts a planet on the ring where the longitude says: lon 0 to the right of the middle, 90 above it (counter-clockwise from the north)', () => {
        const a = one(at('Mars', 0)), b = one(at('Mars', 90)), c = one(at('Mars', 180));
        expect(a.x).toBeCloseTo(320, 9);
        expect(a.y).toBeCloseTo(200, 9);
        expect(b.x).toBeCloseTo(200, 9);
        expect(b.y).toBeCloseTo(80, 9);
        expect(c.x).toBeCloseTo(80, 9);
        expect(c.y).toBeCloseTo(200, 9);
        expect(a.pos).toEqual([60, 0, 0]);
    });

    it('points the name toward the inside of the ring', () => {
        const f = one(at('Mars', 0));
        expect(f.dx).toBeLessThan(-0.99);
        expect(Math.abs(f.dy)).toBeLessThan(0.01);
    });

    it('is beyond a screen edge when the ring takes it past one, and not otherwise', () => {
        expect(one(at('Mars', 0), { R: 100 }).edge).toBe('right');
        expect(one(at('Mars', 180), { R: 100 }).edge).toBe('left');
        expect(one(at('Mars', 90), { R: 100 }).edge).toBe('top');
        expect(one(at('Mars', 270), { R: 100 }).edge).toBe('bottom');
        expect(one(at('Mars', 0), { R: 60 }).edge).toBeNull();
    });

    it('is hidden behind the Earth only when it is farther than the Earth and inside its disc', () => {
        const onDisc = { earth: { x: 320, y: 200, r: 40 } };                       // the Earth's disc drawn where the planet is
        expect(one(at('Mars', 0), onDisc).behindEarth).toBe(true);                 // the eye is 10 from the Earth, the planet 60 off to the side: farther
        expect(one(at('Mars', 0)).behindEarth).toBe(false);                        // the disc is in the middle of the screen, 120 px away: clear of it
        const nearer = one(at('Mars', 0), { ...onDisc, eye: [200, 0, 10], dist: Math.hypot(200, 10) });   // the eye is out on that side: the planet is nearer than the Earth
        expect(nearer.behindEarth).toBe(false);
    });

    it('is in the Sun\'s glow within nine tenths of its radius of the Sun, and not beyond', () => {
        expect(one(at('Mars', 0), { sun: { x: 320 + 40, y: 200, glow: 50 } }).inGlare).toBe(true);
        expect(one(at('Mars', 0), { sun: { x: 320 + 46, y: 200, glow: 50 } }).inGlare).toBe(false);
    });

    it('fades with the ring where text or the screen edge is: full in the clear, nothing under text', () => {
        const text: Rect[] = [{ x0: 300, y0: 190, x1: 340, y1: 210 }];
        expect(one(at('Mars', 0)).mask).toBe(1);
        expect(one(at('Mars', 0), { rects: text }).mask).toBe(0);
        expect(one(at('Mars', 0), { R: 100 }).mask).toBe(0);
    });

    it('is as bright as its look, the ignition and the fade allow, and dimmer on the far side', () => {
        const near = { dist: 61 };                                                 // this flat view puts every planet at depth 1: the near side of the ring is dist - R = 1
        const base = one(at('Venus', 0, -4), near);
        expect(base.far).toBe(0);
        expect(base.gain).toBeCloseTo(base.look.gain, 9);
        expect(one(at('Venus', 0, -4), { ...near, reveal: 0.5 }).gain).toBeCloseTo(0.5 * base.look.gain, 9);
        expect(one(at('Venus', 0, -4), { ...near, reveal: 0 }).gain).toBe(0);
        const far = one(at('Venus', 0, -4));                                       // the default dist of 10 puts it in the farther half
        expect(far.far).toBeGreaterThan(0.3);
        expect(far.gain).toBeLessThan(base.gain);
    });

    it('rings only the chosen planet, at the level asked, faded as the planet is', () => {
        const ps = [at('Mars', 0), at('Venus', 90)];
        const fs = planetFrames(ps, env({ highlight: { name: 'Venus', level: 0.7 } }));
        expect(fs.map(f => [f.name, f.forced, f.hi])).toEqual([['Mars', false, 0], ['Venus', true, 0.7]]);
        expect(planetFrames(ps, env({ highlight: { name: 'Venus', level: 0.7 }, R: 100 }))[1].hi).toBe(0);      // beyond the edge there is nothing to ring
    });
});

describe('PlanetLayer', () => {
    const ps = [at('Mars', 0), at('Venus', 90)];
    const nudged = (dx: number): Mat4 => { const m = [...VP]; m[12] = dx / 200; return m; };       // the whole picture moved by dx px
    const fresh = (layer: PlanetLayer, e: PlanetEnv, positions = ps) => { const before = layer.frames; layer.update(positions, e); return layer.frames !== before; };
    const laid: Rect[] = [];                                       // the renderer keeps one array until the screen is laid out again
    const still = (o: Partial<PlanetEnv> = {}) => env({ rects: laid, ...o });

    it('keeps the same frames, draws and names while the picture has not moved a quarter of a pixel', () => {
        const layer = new PlanetLayer();
        expect(fresh(layer, still())).toBe(true);
        const { draws, views } = layer;
        expect(fresh(layer, still())).toBe(false);
        expect(fresh(layer, still({ vp: nudged(0.2) }))).toBe(false);
        expect(layer.draws).toBe(draws);
        expect(layer.views).toBe(views);
    });

    it('works them out again once the ring has moved a quarter of a pixel from where they were worked out, however slowly it crept there', () => {
        const layer = new PlanetLayer();
        layer.update(ps, still());
        expect(fresh(layer, still({ vp: nudged(0.15) }))).toBe(false);
        expect(fresh(layer, still({ vp: nudged(0.3) }))).toBe(true);                     // from the first position, not from the last look
    });

    it('also for new positions, another highlight or level of it, the ignition, new text rectangles or screen size', () => {
        const layer = new PlanetLayer();
        const rects: Rect[] = [];
        layer.update(ps, env({ rects }));
        expect(fresh(layer, env({ rects }), [...ps])).toBe(true);                         // the ephemeris moved on
        layer.update(ps, env({ rects }));
        expect(fresh(layer, env({ rects, highlight: { name: 'Mars', level: 0.5 } }))).toBe(true);
        expect(fresh(layer, env({ rects, highlight: { name: 'Mars', level: 0.6 } }))).toBe(true);
        expect(fresh(layer, env({ rects, highlight: { name: 'Venus', level: 0.6 } }))).toBe(true);
        expect(fresh(layer, env({ rects, highlight: { name: 'Venus', level: 0.6 } }))).toBe(false);
        expect(fresh(layer, env({ rects, reveal: 0.5 }))).toBe(true);
        expect(fresh(layer, env({ rects: [] , reveal: 0.5 }))).toBe(true);                 // another array: the text was laid out again
        expect(fresh(layer, env({ rects, reveal: 0.5, w: 401 }))).toBe(true);
    });
});

describe('planetDraws', () => {
    it('draws the planets that have any light, with their tint, and none at the start of the ignition', () => {
        const ps = planetPositions(new Date('2026-12-15T18:00:00Z'));
        expect(planetDraws(planetFrames(ps, env({ reveal: 0 })))).toEqual([]);
        const lit = planetDraws(planetFrames(ps, env()));
        expect(lit.length).toBeGreaterThan(0);
        for (const d of lit) { expect(d.gain).toBeGreaterThan(0); expect(d.coreCss).toBeGreaterThan(1); expect(d.tint).toHaveLength(3); }
    });

    it('still draws the ring of a chosen planet whose own light has gone', () => {
        const fs = planetFrames([at('Mars', 0)], env({ highlight: { name: 'Mars', level: 1 } }));
        fs[0].gain = 0;
        expect(planetDraws(fs)).toHaveLength(1);
    });
});

describe('planetLabels', () => {
    it('names the five in capitals, in order, each with its own colour', () => {
        const ls = planetLabels(planetFrames(planetPositions(new Date('2026-12-15T18:00:00Z')), env()));
        expect(ls.map(l => l.name)).toEqual(['MERCURY', 'VENUS', 'MARS', 'JUPITER', 'SATURN']);
        expect(new Set(ls.map(l => l.color)).size).toBe(5);
    });

    it('cannot show a name behind the Earth or where the ring has faded away, and says so', () => {
        const hid = planetLabels(planetFrames([at('Mars', 0)], env({ earth: { x: 320, y: 200, r: 40 } })))[0];
        expect(hid.blocked).toBe(true);
        const faded = planetLabels(planetFrames([at('Mars', 0)], env({ rects: [{ x0: 300, y0: 190, x1: 340, y1: 210 }] })))[0];
        expect(faded.blocked).toBe(true);
        expect(planetLabels(planetFrames([at('Mars', 0)], env()))[0].blocked).toBe(false);
    });

    it('lets a name through the Sun\'s glow only when it is the chosen one, and keeps its place in line otherwise', () => {
        const glare = { sun: { x: 330, y: 200, glow: 50 } };
        const plain = planetLabels(planetFrames([at('Mars', 0)], env(glare)))[0];
        const chosen = planetLabels(planetFrames([at('Mars', 0)], env({ ...glare, highlight: { name: 'Mars', level: 1 } })))[0];
        expect(plain.inGlare && !plain.forced).toBe(true);
        expect(chosen.inGlare && chosen.forced).toBe(true);
        expect(chosen.priority).toBeLessThan(plain.priority);
        expect(chosen.r).toBe(PLANET_RING_PX + 2);                                // its ring is cleared
    });

    it('stands any planet\'s name at the edge it is beyond, where the ring is faded away, and the chosen one\'s is marked as chosen', () => {
        const plain = planetLabels(planetFrames([at('Mars', 0)], env({ R: 100 })))[0];
        const chosen = planetLabels(planetFrames([at('Mars', 0)], env({ R: 100, highlight: { name: 'Mars', level: 1 } })))[0];
        expect(plain.edge).toBe('right');
        expect(plain.blocked).toBe(false);
        expect(plain.forced).toBe(false);
        expect(chosen.edge).toBe('right');
        expect(chosen.forced).toBe(true);
        expect(chosen.blocked).toBe(false);
    });

    it('keeps the name where the planet is while the ring is still drawn well enough there, even inside the edge margin', () => {
        const f = planetFrames([at('Mars', 0)], env({ R: 96 }))[0];                // 8 px from the edge: the ring is at three quarters
        expect(f.edge).toBe('right');
        expect(f.mask).toBeGreaterThan(0.6);
        const l = planetLabels([f])[0];
        expect(l.edge).toBeNull();
        expect(l.blocked).toBe(false);
    });

    it('has no marker for a planet faded by text away from the edges: it is simply without a name there', () => {
        const l = planetLabels(planetFrames([at('Mars', 0)], env({ rects: [{ x0: 300, y0: 190, x1: 340, y1: 210 }] })))[0];
        expect(l.edge).toBeNull();
        expect(l.blocked).toBe(true);
    });
});
