// Geometry of the instrument skin: the ecliptic ring with its tick scale and the 13 IAU sector
// boundaries, and the Moon ring. Pure, so the renderer only uploads what this returns.
import { constellationSectors } from './sky';
import type { Vec3 } from './vec';

const RAD = Math.PI / 180;

// One instance per hairline segment: ax ay az  bx by bz  r g b a  lonDeg kind.
export const RING_FLOATS = 12;
export const RingKind = { Ring: 0, Minor: 1, Decade: 2, Sector: 3, Moon: 4 } as const;

const COLOR: Vec3 = [0.745, 0.804, 1.0];                              // rgb(190,205,255), the 2D ring's colour
const ALPHA = { ring: 0.16, minor: 0.07, decade: 0.18, sector: 0.36, moon: 0.09 };
const TICK = { minor: 0.024, decade: 0.045, sector: 0.09 };              // length as a fraction of the ring radius

const at = (r: number, deg: number): Vec3 => [r * Math.cos(deg * RAD), r * Math.sin(deg * RAD), 0];

export function buildRing(ringRadius: number, moonRingRadius: number): { data: Float32Array<ArrayBuffer>; count: number } {
    const rows: number[] = [];
    const push = (a: Vec3, b: Vec3, alpha: number, lon: number, kind: number) =>
        rows.push(a[0], a[1], a[2], b[0], b[1], b[2], COLOR[0], COLOR[1], COLOR[2], alpha, lon, kind);
    const tick = (deg: number, len: number, alpha: number, kind: number) =>
        push(at(ringRadius * (1 - len / 2), deg), at(ringRadius * (1 + len / 2), deg), alpha, deg, kind);

    for (let i = 0; i < 360; i++) push(at(ringRadius, i), at(ringRadius, i + 1), ALPHA.ring, i + 0.5, RingKind.Ring);
    for (let i = 0; i < 360; i++) tick(i, TICK.minor, ALPHA.minor, RingKind.Minor);
    for (let i = 0; i < 360; i += 10) tick(i, TICK.decade, ALPHA.decade, RingKind.Decade);
    for (const s of constellationSectors()) tick(s.start, TICK.sector, ALPHA.sector, RingKind.Sector);
    for (let i = 0; i < 360; i += 2) push(at(moonRingRadius, i), at(moonRingRadius, i + 2), ALPHA.ring * 0.55, i + 1, RingKind.Moon);

    return { data: new Float32Array(rows), count: rows.length / RING_FLOATS };
}

export interface SectorLabel {
    name: string;
    abbr: string;
    lonStart: number;
    lonEnd: number;   // may exceed 360 for the Pisces sector that wraps through 0°
    lonMid: number;   // [0,360)
    pos: Vec3;        // just outside the ring, on the ecliptic plane
}

export function sectorLabels(ringRadius: number, labelOffset: number): SectorLabel[] {
    return constellationSectors().map(s => ({
        name: s.name, abbr: s.abbr, lonStart: s.start, lonEnd: s.end, lonMid: s.mid,
        pos: at(ringRadius + labelOffset, s.mid),
    }));
}
