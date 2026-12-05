import { describe, it, expect } from 'vitest';
import { chooseFloatYaw, milkyWayYearFraction } from './skyHeading';
import { FIT_PITCH_DEG, framing } from './skyFraming';
import { overlayRects, pointInRects } from './skyOverlayModel';
import { galacticToScene } from './skyGl';
import { skyAt } from './sky';
import { mat3Transpose } from './vec';

const RAD = Math.PI / 180;
const date = (m: number, d: number) => new Date(Date.UTC(2027, m - 1, d, 12));
const SEASONS: Array<[string, Date]> = [['Mar 20', date(3, 20)], ['Jun 21', date(6, 21)], ['Sep 22', date(9, 22)], ['Dec 21', date(12, 21)]];

function headingFor(d: Date, w: number, h: number, extra: { mirror?: boolean; keepYawDeg?: number } = {}) {
    return chooseFloatYaw({ sunLonDeg: skyAt(d).sunLon, w, h, sceneToGal: mat3Transpose(galacticToScene(d)), ...extra });
}

describe('chooseFloatYaw', () => {
    it.each(SEASONS)('%s desktop: the Earth is at least 55 percent lit and the Sun is clear of the text', (_n, d) => {
        const hd = headingFor(d, 1280, 800);
        expect(hd.lit).toBeGreaterThanOrEqual(0.55);
        expect(hd.sunOnScreen).toBe(true);
        expect(Math.abs(hd.sunAzDeg)).toBeLessThanOrEqual(90);
    });

    it.each(SEASONS)('%s phone: the Sun is always visible, even though the ring is cropped at the sides', (_n, d) => {
        const hd = headingFor(d, 390, 844);
        expect(hd.sunOnScreen).toBe(true);
        expect(hd.lit).toBeGreaterThanOrEqual(0.55);
    });

    it('yaw and Sun azimuth agree: the Sun sits at (Sun longitude - yaw) from the camera', () => {
        const d = date(11, 27);
        const hd = headingFor(d, 1280, 800);
        const diff = ((skyAt(d).sunLon - hd.yawDeg - hd.sunAzDeg + 540) % 360) - 180;
        expect(Math.abs(diff)).toBeLessThan(1e-6);
    });

    it('is deterministic', () => {
        expect(headingFor(date(2, 2), 1280, 800)).toEqual(headingFor(date(2, 2), 1280, 800));
    });

    it('the chosen camera sits nearer the Sun than the Earth\'s far side, so the near face is the lit one', () => {
        for (const [, d] of SEASONS) expect(Math.abs(headingFor(d, 1366, 768).sunAzDeg)).toBeLessThan(90);
    });
});

describe('Milky Way behind the Earth', () => {
    const days = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i, 12)));

    it('the band is behind the Earth (view axis within 12 degrees of the galactic plane) on at least half the days of the year, desktop', () => {
        const f = milkyWayYearFraction(days, 1280, 800, 12);
        expect(f).toBeGreaterThanOrEqual(0.5);
    });

    it('a looser definition (20 degrees) is at least as often', () => {
        expect(milkyWayYearFraction(days, 1280, 800, 20)).toBeGreaterThanOrEqual(milkyWayYearFraction(days, 1280, 800, 12));
    });

    it('framing used for the Sun test is the real one (sanity: a desktop ring is wider than tall)', () => {
        const f = framing(1280, 800, 33);
        expect(f.rz).toBeGreaterThan(400);
    });
});

// Where the Sun's centre lands on screen for a heading, with the projection mirrored or not (x flipped about the dial centre).
function sunScreen(az: number, w: number, h: number, mirror: boolean): { x: number; y: number; glow: number } {
    const e = FIT_PITCH_DEG * RAD, f = framing(w, h, FIT_PITCH_DEG), fPx = f.distance * f.ppu;
    const depth = f.distance - f.ringRadius * Math.cos(az * RAD) * Math.cos(e);
    const dx = (fPx * f.ringRadius * Math.sin(az * RAD)) / depth;
    return { x: f.cx + (mirror ? -dx : dx), y: f.cy + (fPx * f.ringRadius * Math.cos(az * RAD) * Math.sin(e)) / depth, glow: (0.5 * fPx) / depth };
}

describe('chooseFloatYaw with a mirrored Earth', () => {
    it.each(SEASONS)('%s: the Sun stays on screen and clear of the text when the picture is mirrored', (_n, d) => {
        for (const [w, h] of [[1280, 800], [390, 844]] as Array<[number, number]>) {
            const hd = headingFor(d, w, h, { mirror: true });
            expect(hd.lit).toBeGreaterThanOrEqual(0.55);
            const sun = sunScreen(hd.sunAzDeg, w, h, true);
            expect(sun.x - sun.glow).toBeGreaterThan(0);
            expect(sun.x + sun.glow).toBeLessThan(w);
            expect(pointInRects(sun.x, sun.y, overlayRects(w, h), sun.glow)).toBe(false);
        }
    });

    it('prefers the Sun on the right of the screen in both pictures, so it is on the other side of the camera when mirrored', () => {
        const d = SEASONS[1][1];
        // no galactic preference (a plane everywhere), so only the side preference is left to decide
        const flat = { sunLonDeg: skyAt(d).sunLon, w: 1280, h: 800, sceneToGal: [1, 0, 0, 0, 1, 0, 0, 0, 0] as never };
        expect(chooseFloatYaw({ ...flat, mirror: false }).sunAzDeg).toBeGreaterThan(0);
        expect(chooseFloatYaw({ ...flat, mirror: true }).sunAzDeg).toBeLessThan(0);
    });
});

describe('chooseFloatYaw keeps a heading that still works', () => {
    it('returns the kept heading when it passes the rules, so switching the mirror does not turn the sky for nothing', () => {
        const d = SEASONS[0][1];
        const physical = headingFor(d, 1280, 800);
        const kept = headingFor(d, 1280, 800, { keepYawDeg: physical.yawDeg });
        expect(kept.yawDeg).toBe(physical.yawDeg);
        const odd = headingFor(d, 1280, 800, { keepYawDeg: physical.yawDeg + 2 });          // between two 5-degree steps
        expect(odd.yawDeg).toBe(physical.yawDeg + 2);
    });
    it('drops it when it no longer passes (the Earth would be mostly dark)', () => {
        const d = SEASONS[0][1];
        const sunLon = skyAt(d).sunLon;
        const dark = headingFor(d, 1280, 800, { keepYawDeg: sunLon + 180 });                  // looking from the night side
        expect(dark.yawDeg).not.toBe(sunLon + 180);
        expect(dark.lit).toBeGreaterThanOrEqual(0.55);
    });
});
