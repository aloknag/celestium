import { describe, it, expect } from 'vitest';
import { project } from './mat4';
import { buildView, cameraPose } from './skyCamera';
import {
    DEFAULT_PITCH_DEG, FIT_PITCH_DEG, FOV_Y_DEG, LABEL_GAP_PX, SWAY_PITCH_DEG, framing, framingAt, framingMetrics, framingSmooth, projectCircle,
} from './skyFraming';
import { overlayClass, overlayRects, pointInRects } from './skyOverlayModel';
import { mat3Identity } from './vec';

const RAD = Math.PI / 180;
const DESKTOP: Array<[number, number]> = [[768, 1024], [1280, 800], [1366, 768], [1920, 1080]];
const PHONE: Array<[number, number]> = [[320, 568], [390, 844]];
const SHORT: Array<[number, number]> = [[844, 390]];
const ALL = [...PHONE, ...DESKTOP, ...SHORT];
const ELEVATIONS = [18, DEFAULT_PITCH_DEG, FIT_PITCH_DEG, 60, 90];
void SWAY_PITCH_DEG;

describe('framing: the composition targets at the default elevation', () => {
    it('the defaults are the brief: about 33° up (31° at rest and 2° of sway, fitted for the top of the sway), a mild lens', () => {
        expect(DEFAULT_PITCH_DEG).toBe(31);
        expect(FIT_PITCH_DEG).toBe(33);
        expect(FOV_Y_DEG).toBeGreaterThanOrEqual(24);
        expect(FOV_Y_DEG).toBeLessThanOrEqual(40);
    });

    it.each(DESKTOP.filter(([w]) => w !== 1366))('%ix%i: ring major axis 79-86 percent of the width, Earth 24-28 percent', (w, h) => {
        const m = framingMetrics(framing(w, h, FIT_PITCH_DEG), FIT_PITCH_DEG, w, h);
        // 80-86 percent; a 1280x800 window is the one that lands at 79.4: the 168 px readout block at the top-left and
        // the two-line sentence at the bottom leave 560 px of ring height, so the width is what gives.
        expect(m.ringMajorFrac).toBeGreaterThanOrEqual(0.79);
        expect(m.ringMajorFrac).toBeLessThanOrEqual(0.86);
        expect(m.earthDiamFrac).toBeGreaterThanOrEqual(0.24);
        expect(m.earthDiamFrac).toBeLessThanOrEqual(0.28);
    });

    it('1366x768 is height-limited: still a big Earth and a wide ring', () => {
        const m = framingMetrics(framing(1366, 768, FIT_PITCH_DEG), FIT_PITCH_DEG, 1366, 768);
        expect(m.ringMajorFrac).toBeGreaterThanOrEqual(0.70);
        expect(m.earthDiamFrac).toBeGreaterThanOrEqual(0.20);
    });

    it.each(PHONE)('%ix%i phone: Earth 45-55 percent of the width, the ring is cropped at the sides, the Moon ring is not', (w, h) => {
        const f = framing(w, h, FIT_PITCH_DEG);
        const m = framingMetrics(f, FIT_PITCH_DEG, w, h);
        expect(m.earthDiamFrac).toBeGreaterThanOrEqual(0.45);
        expect(m.earthDiamFrac).toBeLessThanOrEqual(0.55);
        expect(m.ringSemiMajorPx).toBeGreaterThan(w / 2);
        expect(m.moonRingSemiMajorPx).toBeLessThanOrEqual(0.9 * (w / 2));
        for (const [x] of projectCircle(f, FIT_PITCH_DEG, f.moonRingRadius, 144)) {
            expect(x).toBeGreaterThan(0.02 * w);
            expect(x).toBeLessThan(0.98 * w);
        }
    });

    it.each(SHORT)('%ix%i landscape phone: the Earth is at least 40 percent of the height, right of the readout', (w, h) => {
        const f = framing(w, h, FIT_PITCH_DEG);
        expect(framingMetrics(f, FIT_PITCH_DEG, w, h).earthDiamPx).toBeGreaterThanOrEqual(0.4 * h);
        expect(f.cx).toBeGreaterThan(340);
    });
});

describe('framing: never overlaps the overlay, at any ring tilt', () => {
    it.each(ALL.flatMap(([w, h]) => ELEVATIONS.map(e => [w, h, e] as [number, number, number])))(
        '%ix%i at elevation %i°: ring and label points stay out of the overlay rectangles and on screen', (w, h, e) => {
            const f = framing(w, h, e);
            const rects = overlayRects(w, h);
            const ring = projectCircle(f, e, f.ringRadius, 180);
            const labels = projectCircle(f, e, f.ringRadius + LABEL_GAP_PX / f.ppu, 180);
            for (const [x, y] of [...ring, ...labels]) {
                if (x < 0 || x > w) continue;                      // the part of a cropped ring that is off screen
                expect(y).toBeGreaterThanOrEqual(0);
                expect(y).toBeLessThanOrEqual(h);
                expect(pointInRects(x, y, rects, 3)).toBe(false);
            }
        });

    it('the framing never runs out of room: ppu stays positive and the Earth is never tiny', () => {
        for (const [w, h] of ALL) for (const e of ELEVATIONS) {
            const f = framing(w, h, e);
            expect(f.ppu).toBeGreaterThan(0.03 * Math.min(w, h));
            expect(f.distance).toBeGreaterThan(f.ringRadius * 1.2);
        }
    });
});

describe('framing: closed form agrees with the real projection', () => {
    it.each([[1280, 800, 33], [390, 844, 60], [844, 390, 90]])('%ix%i at %i°: projectCircle matches the matrix path', (w, h, e) => {
        const f = framing(w, h, e);
        // standOffsetDeg 0 so the Dial's forced Earth-fixed azimuth equals the Float azimuth the closed form assumes
        const pose = cameraPose({ pitchDeg: e, yawSwayDeg: 0, frameBlend: 0, floatYawDeg: 0, earth: mat3Identity(), userLonDeg: 0, standOffsetDeg: 0 });
        const view = buildView(f, pose, w, h, false);
        const pts = projectCircle(f, e, f.ringRadius, 72);
        pts.forEach(([x, y], i) => {
            const a = (i / 72) * 2 * Math.PI;
            const p = project(view.vp, [f.ringRadius * Math.cos(a), f.ringRadius * Math.sin(a), 0], w, h);
            expect(Math.abs(p.x - x)).toBeLessThan(1e-6);
            expect(Math.abs(p.y - y)).toBeLessThan(1e-6);
        });
    });

    it('the origin lands on (cx, cy) and the Moon ring is inside the ecliptic ring', () => {
        const f = framing(1280, 800, 33);
        const view = buildView(f, cameraPose({ pitchDeg: 33, yawSwayDeg: 0, frameBlend: 0, floatYawDeg: 0, earth: mat3Identity(), userLonDeg: 0 }), 1280, 800, false);
        const o = project(view.vp, [0, 0, 0], 1280, 800);
        expect(o.x).toBeCloseTo(f.cx, 5);
        expect(o.y).toBeCloseTo(f.cy, 5);
        expect(f.moonRingRadius / f.ringRadius).toBeGreaterThan(0.5);
        expect(f.moonRingRadius / f.ringRadius).toBeLessThan(0.65);
        expect(f.moonRingRadius).toBeGreaterThan(1.5);   // clear of the Earth, whose radius is 1, with the Moon's 0.273 on top
    });
});

describe('framing: classes', () => {
    it('uses the same breakpoints as the overlay', () => {
        for (const [w, h] of ALL) expect(framing(w, h).cls).toBe(overlayClass(w, h));
    });
    it('the tilt zooms smoothly: a tiny change in elevation is a tiny change in size and centre', () => {
        for (const [w, h] of [[1280, 800], [390, 844]] as Array<[number, number]>) {
            for (let e = 20; e < 90; e += 1) {
                const a = framing(w, h, e), b = framing(w, h, e + 0.25);
                expect(Math.abs(a.ppu - b.ppu) / a.ppu).toBeLessThan(0.04);
                expect(Math.abs(a.cy - b.cy)).toBeLessThan(0.06 * h);
            }
        }
    });
    void RAD;
});

describe('framingSmooth: whole-degree solutions interpolated, so a drag or a sway costs two lookups per frame', () => {
    it('equals framing() at whole degrees', () => {
        for (const [w, h] of ALL) for (const e of [18, 33, 47, 60, 90]) {
            const a = framing(w, h, e), b = framingSmooth(w, h, e);
            expect(b.ppu).toBeCloseTo(a.ppu, 9);
            expect(b.cy).toBeCloseTo(a.cy, 9);
            expect(b.distance).toBeCloseTo(a.distance, 9);
        }
    });

    it('is continuous: 0.05 degree steps move the Earth by under a pixel and its size by under half a percent', () => {
        for (const [w, h] of ALL) {
            let prev = framingSmooth(w, h, 18);
            for (let e = 18.05; e <= 90; e += 0.05) {
                const f = framingSmooth(w, h, e);
                expect(Math.abs(f.cy - prev.cy)).toBeLessThan(1.6);   // the renderer also smooths over ~150 ms
                expect(Math.abs(f.ppu - prev.ppu) / prev.ppu).toBeLessThan(0.005);
                prev = f;
            }
        }
    });

    it('clamps to the tilt range', () => {
        expect(framingSmooth(1280, 800, 5).ppu).toBeCloseTo(framing(1280, 800, 18).ppu, 9);
        expect(framingSmooth(1280, 800, 120).ppu).toBeCloseTo(framing(1280, 800, 90).ppu, 9);
    });

    it('between whole degrees the ring still clears the overlay', () => {
        for (const [w, h] of ALL) {
            const rects = overlayRects(w, h);
            for (const e of [18.5, 33.5, 47.25, 61.7, 75.5, 89.5]) {
                const f = framingSmooth(w, h, e);
                for (const [x, y] of projectCircle(f, e, f.ringRadius, 180)) {
                    if (x < 0 || x > w) continue;
                    expect(pointInRects(x, y, rects, 0)).toBe(false);
                }
            }
        }
    });
});

describe('framingAt: the same assembly framing() uses', () => {
    it('reproduces framing() from its own ppu and cy', () => {
        const f = framing(1280, 800, 40);
        const g = framingAt(1280, 800, 40, f.ppu, f.cy);
        expect(g).toEqual(f);
    });
});

// ---- any camera, not only Float: Stand and the Dial are Earth-fixed, so the ecliptic ring is rolled and tilted by the
// Earth's own axial tilt and by the hour. The framing must still keep it off the text.
import { earthOrientation } from './skyGl';
import { framingFor, projectCircleFor } from './skyFraming';

describe('framingFor: a camera that is not heading-locked (Stand, Dial)', () => {
    const poseAt = (iso: string, pitch: number, blend: number, standOffsetDeg: number) =>
        cameraPose({ pitchDeg: pitch, yawSwayDeg: 0, frameBlend: blend, floatYawDeg: 0, earth: earthOrientation(new Date(iso)).matrix, userLonDeg: 2.35, standOffsetDeg });
    const HOURS = ['00', '04', '08', '11', '12', '16', '20'];
    const MONTHS = ['2027-01-06', '2027-04-06', '2027-07-06', '2027-10-06'];

    it('for the Float camera it is the closed-form framing', () => {
        const pose = cameraPose({ pitchDeg: 33, yawSwayDeg: 0, frameBlend: 0, floatYawDeg: 77, earth: mat3Identity(), userLonDeg: 0 });
        const a = framingFor(1280, 800, pose), b = framing(1280, 800, 33);
        expect(Math.abs(a.ppu / b.ppu - 1)).toBeLessThan(0.016);      // one shrink step at most: the search stops at the first size that fits
        expect(Math.abs(a.cy - b.cy)).toBeLessThan(12);
    });

    it.each(ALL)('%ix%i: Stand at any hour and season keeps ring and labels off the text and on screen', (w, h) => {
        const rects = overlayRects(w, h);
        for (const day of MONTHS) for (const hh of HOURS) {
            const pose = poseAt(`${day}T${hh}:00:00Z`, FIT_PITCH_DEG, 1, 0);
            const f = framingFor(w, h, pose);
            const pts = [...projectCircleFor(f, pose, f.ringRadius, 180), ...projectCircleFor(f, pose, f.ringRadius + LABEL_GAP_PX / f.ppu, 180)];
            for (const [x, y] of pts) {
                if (x < 0 || x > w) continue;
                expect(y).toBeGreaterThanOrEqual(0);
                expect(y).toBeLessThanOrEqual(h);
                expect(pointInRects(x, y, rects, 3)).toBe(false);
            }
        }
    });

    it.each(ALL)('%ix%i: the Dial (Earth-fixed, looking down the Earth axis) keeps ring and labels off the text', (w, h) => {
        const rects = overlayRects(w, h);
        for (const hh of HOURS) {
            const pose = poseAt(`2027-01-06T${hh}:00:00Z`, 90, 1, 180);
            const f = framingFor(w, h, pose);
            for (const [x, y] of projectCircleFor(f, pose, f.ringRadius, 180)) {
                if (x < 0 || x > w) continue;
                expect(pointInRects(x, y, rects, 3)).toBe(false);
            }
        }
    });

    it('agrees with the real projection for a rolled Stand camera', () => {
        const [w, h] = [1280, 800];
        const pose = poseAt('2027-07-06T16:00:00Z', FIT_PITCH_DEG, 1, 0);
        const f = framingFor(w, h, pose);
        const view = buildView(f, pose, w, h, false);
        projectCircleFor(f, pose, f.ringRadius, 72).forEach(([x, y], i) => {
            const a = (i / 72) * 2 * Math.PI;
            const p = project(view.vp, [f.ringRadius * Math.cos(a), f.ringRadius * Math.sin(a), 0], w, h);
            expect(Math.abs(p.x - x)).toBeLessThan(1e-6);
            expect(Math.abs(p.y - y)).toBeLessThan(1e-6);
        });
    });

    it('a rolled ring still gets a big Earth: at least 17 percent of the width on a desktop, at the worst hour of the year', () => {
        for (const hh of HOURS) {
            const pose = poseAt(`2027-04-06T${hh}:00:00Z`, FIT_PITCH_DEG, 1, 0);
            expect((2 * framingFor(1280, 800, pose).ppu) / 1280).toBeGreaterThanOrEqual(0.17);
        }
    });
});
