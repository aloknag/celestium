// Tiny vector and 3x3 matrix helpers for the immersive sky (pure, no allocation tricks).

export type Vec3 = readonly [number, number, number];
// Column-major: m[0..2] is the first column, so the array uploads straight to uniformMatrix3fv.
export type Mat3 = readonly number[];

const RAD = Math.PI / 180;

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];

export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);

export const normalize = (a: Vec3): Vec3 => {
    const l = length(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};

export const angleDeg = (a: Vec3, b: Vec3): number => {
    const c = dot(a, b) / ((length(a) * length(b)) || 1);
    return Math.acos(Math.min(1, Math.max(-1, c))) / RAD;
};

// Longitude in [0,360) measured from +x toward +y, latitude from the xy plane toward +z.
export const lonLatDeg = (v: Vec3): { lon: number; lat: number } => {
    const lon = Math.atan2(v[1], v[0]) / RAD;
    return { lon: ((lon % 360) + 360) % 360, lat: Math.asin(Math.min(1, Math.max(-1, v[2] / (length(v) || 1)))) / RAD };
};

export const mat3Identity = (): Mat3 => [1, 0, 0, 0, 1, 0, 0, 0, 1];

export const mat3Columns = (a: Vec3, b: Vec3, c: Vec3): Mat3 => [...a, ...b, ...c];

export const mat3Apply = (m: Mat3, v: Vec3): Vec3 => [
    m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
    m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];

// a·b: apply b first, then a.
export const mat3Mul = (a: Mat3, b: Mat3): Mat3 => {
    const col = (j: number): Vec3 => mat3Apply(a, [b[3 * j], b[3 * j + 1], b[3 * j + 2]]);
    return mat3Columns(col(0), col(1), col(2));
};

export const mat3Transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

export const rotX = (rad: number): Mat3 => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [1, 0, 0, 0, c, s, 0, -s, c];
};

export const rotZ = (rad: number): Mat3 => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [c, s, 0, -s, c, 0, 0, 0, 1];
};
