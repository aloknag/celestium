// Picking: which gesture a press starts. Dragging the Earth or the disc inside the Moon ring turns
// time; dragging anywhere else tilts the camera. Pure ray geometry on the same view the renderer uses.
import { dot, length, normalize } from './vec';
import type { Vec3 } from './vec';

export interface RayCam {
    eye: Vec3; right: Vec3; up: Vec3; fwd: Vec3;
    tan: [number, number]; shift: [number, number]; mirror: boolean;
}

// Unit world-space direction of the ray through a pixel (CSS px, y down). Inverse of the projection in
// mat4.perspectiveShifted including its principal-point shift and mirror.
export function pixelRay(c: RayCam, px: number, py: number, w: number, h: number): Vec3 {
    const nx = (px / w) * 2 - 1 - c.shift[0];
    const ny = 1 - (py / h) * 2 - c.shift[1];
    const sx = (c.mirror ? -nx : nx) * c.tan[0];
    const sy = ny * c.tan[1];
    return normalize([
        c.fwd[0] + c.right[0] * sx + c.up[0] * sy,
        c.fwd[1] + c.right[1] * sx + c.up[1] * sy,
        c.fwd[2] + c.right[2] * sx + c.up[2] * sy,
    ]);
}

export function hitsSphere(o: Vec3, d: Vec3, c: Vec3, r: number): boolean {
    const oc: Vec3 = [o[0] - c[0], o[1] - c[1], o[2] - c[2]];
    const b = dot(oc, d);
    return b < 0 && b * b - (dot(oc, oc) - r * r) >= 0;
}

// Distance from the origin of where the ray meets the ecliptic plane (z = 0); null if it never does.
export function planeRadius(o: Vec3, d: Vec3): number | null {
    if (Math.abs(d[2]) < 1e-9) return null;
    const t = -o[2] / d[2];
    if (t <= 0) return null;
    return length([o[0] + d[0] * t, o[1] + d[1] * t, 0]);
}

const EARTH_PICK = 1.18;     // a little generous: the atmosphere counts as the planet
const DISC_PICK = 1.06;

export function pickTarget(c: RayCam, px: number, py: number, w: number, h: number, moonRing: number): 'scrub' | 'tilt' {
    const d = pixelRay(c, px, py, w, h);
    if (hitsSphere(c.eye, d, [0, 0, 0], EARTH_PICK)) return 'scrub';
    const r = planeRadius(c.eye, d);
    return r !== null && r <= moonRing * DISC_PICK ? 'scrub' : 'tilt';
}
