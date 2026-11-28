import { describe, it, expect } from 'vitest';
import { chooseFloatYaw, milkyWayYearFraction } from './skyHeading';
import { framing } from './skyFraming';
import { galacticToScene } from './skyGl';
import { skyAt } from './sky';
import { mat3Transpose } from './vec';

const date = (m: number, d: number) => new Date(Date.UTC(2027, m - 1, d, 12));
const SEASONS: Array<[string, Date]> = [['Mar 20', date(3, 20)], ['Jun 21', date(6, 21)], ['Sep 22', date(9, 22)], ['Dec 21', date(12, 21)]];

function headingFor(d: Date, w: number, h: number) {
    return chooseFloatYaw({ sunLonDeg: skyAt(d).sunLon, w, h, sceneToGal: mat3Transpose(galacticToScene(d)) });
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
