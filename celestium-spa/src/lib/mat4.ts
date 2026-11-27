// 4x4 matrices, column-major (m[4*col + row]) so they upload straight to uniformMatrix4fv.
import { cross, dot, normalize } from './vec';
import type { Vec3 } from './vec';

export type Mat4 = number[];

const RAD = Math.PI / 180;

export const mat4Identity = (): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// a·b: apply b first, then a.
export function mat4Mul(a: Mat4, b: Mat4): Mat4 {
    const out = new Array<number>(16).fill(0);
    for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
            let s = 0;
            for (let k = 0; k < 4; k++) s += a[4 * k + r] * b[4 * c + k];
            out[4 * c + r] = s;
        }
    }
    return out;
}

// World to camera: the camera looks down -z with +y up.
export function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
    const f = normalize([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
    const s = normalize(cross(f, up));
    const u = cross(s, f);
    return [
        s[0], u[0], -f[0], 0,
        s[1], u[1], -f[1], 0,
        s[2], u[2], -f[2], 0,
        -dot(s, eye), -dot(u, eye), dot(f, eye), 1,
    ];
}

// OpenGL perspective whose principal point is moved by (shiftX, shiftY) in NDC at every depth, so the
// origin can be placed on any pixel without resizing the viewport (the dial layout decides where).
export function perspectiveShifted(fovYDeg: number, aspect: number, near: number, far: number,
                                   shiftX: number, shiftY: number): Mat4 {
    const f = 1 / Math.tan((fovYDeg * RAD) / 2);
    const nf = 1 / (near - far);
    return [
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        -shiftX, -shiftY, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0,
    ];
}

export function transformPoint(m: Mat4, p: Vec3): [number, number, number, number] {
    return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
        m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15],
    ];
}

// World point to CSS pixels (y down). depth is NDC z in [-1,1]; w is the view distance.
export function project(m: Mat4, p: Vec3, w: number, h: number): { x: number; y: number; depth: number; w: number } {
    const c = transformPoint(m, p);
    return { x: ((c[0] / c[3] + 1) / 2) * w, y: ((1 - c[1] / c[3]) / 2) * h, depth: c[2] / c[3], w: c[3] };
}

// Pre-multiply by diag(-1,1,1,1): the whole image is mirrored left to right (handedness 'mirror').
// The caller must also flip the front-face winding; DOM labels are positioned, never mirrored.
export function mirrorX(m: Mat4): Mat4 {
    const out = m.slice();
    for (let c = 0; c < 4; c++) out[4 * c] = -out[4 * c];
    return out;
}
