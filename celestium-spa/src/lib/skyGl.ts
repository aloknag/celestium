import * as Astronomy from 'astronomy-engine';
import { cross, dot, mat3Apply, mat3Columns, mat3Mul, normalize, rotZ } from './vec';
import type { Mat3, Vec3 } from './vec';

// Pure orientation math for the immersive sky scene. The scene frame is the true ecliptic of
// date (astronomy-engine "ECT"): +x toward the March equinox, +z toward the north ecliptic
// pole, so a body's longitude is atan2(y, x) and agrees with lib/sky.ts. Matrices are
// column-major (see vec.ts) and map body-fixed vectors into the scene frame.

const RAD = Math.PI / 180;

// Mean radii in km (IAU): 1737.4 / 6371.0088 = 0.2727, shown as 0.273.
export const MOON_EARTH_RATIO = 1737.4 / 6371.0088;

export interface EarthOrientation {
    gastDeg: number;       // Greenwich apparent sidereal time as an angle, [0,360)
    obliquityDeg: number;  // true obliquity of date, about 23.4°
    matrix: Mat3;          // Earth-fixed (x: lat 0 lon 0, y: 90°E, z: north pole) to scene
    axis: Vec3;            // north pole in the scene frame (third column of matrix)
}

export interface MoonState {
    dir: Vec3;        // unit vector from the Earth to the Moon, scene frame
    distKm: number;
    libLat: number;   // selenographic latitude of the sub-Earth point, degrees, north positive
    libLon: number;   // selenographic longitude of the sub-Earth point, degrees, east positive
    matrix: Mat3;     // Moon-fixed (x: lat 0 lon 0, y: 90°E, z: north pole) to scene
    earthshine: number; // 0..1
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];

// astronomy-engine stores each rotation row as the image of one basis vector, which is exactly
// one column of our column-major Mat3 (RotateVector reads rot[j][i] for output component i).
const fromAstronomy = (r: Astronomy.RotationMatrix): Mat3 => [...r.rot[0], ...r.rot[1], ...r.rot[2]];

export function geoToEarthFixed(latDeg: number, lonDeg: number): Vec3 {
    const la = latDeg * RAD, lo = lonDeg * RAD;
    return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}

// Mean equator and equinox of J2000 to the scene frame (precession and nutation of date).
export function eqjToScene(date: Date): Mat3 {
    return fromAstronomy(Astronomy.Rotation_EQJ_ECT(date));
}

// Galactic coordinates (IAU 1958 definition) to the scene frame: x toward the galactic centre.
export function galacticToScene(date: Date): Mat3 {
    return mat3Mul(eqjToScene(date), fromAstronomy(Astronomy.Rotation_GAL_EQJ()));
}

// spinDeg overrides the angle the Earth is drawn at (the axis and its tilt stay those of `date`): MONTH and
// YEAR hold the wheel pinned, so the Earth must not spin hundreds of turns a second. gastDeg stays the true angle.
export function earthOrientation(date: Date, spinDeg?: number): EarthOrientation {
    const gastDeg = Astronomy.SiderealTime(date) * 15;
    const eqdToScene = fromAstronomy(Astronomy.Rotation_EQD_ECT(date));
    const matrix = mat3Mul(eqdToScene, rotZ((spinDeg ?? gastDeg) * RAD));
    return {
        gastDeg,
        obliquityDeg: Astronomy.e_tilt(Astronomy.MakeTime(date)).tobl,
        matrix,
        axis: [matrix[6], matrix[7], matrix[8]],
    };
}

export function sunDirection(date: Date): Vec3 {
    const v = Astronomy.GeoVector(Astronomy.Body.Sun, date, true);
    return normalize(mat3Apply(eqjToScene(date), [v.x, v.y, v.z]));
}

// Fraction of the Earth's disc lit as seen from the Moon: full at new Moon, none at full Moon.
export function earthshine(elongDeg: number): number {
    return (1 + Math.cos(elongDeg * RAD)) / 2;
}

export function moonState(date: Date): MoonState {
    const lib = Astronomy.Libration(date);
    const m = Astronomy.GeoMoon(date);
    const dir = normalize(mat3Apply(eqjToScene(date), [m.x, m.y, m.z]));

    // Moon-fixed frame from the libration angles (b, l) of the sub-Earth point. The sub-Earth
    // point must face the Earth, and the pole is the point on the cone 90° - b from the Earth
    // direction that lies closest to the ecliptic pole: the real pole is within 1.54° of it.
    const b = lib.elat * RAD, l = lib.elon * RAD;
    const toEarth: Vec3 = [-dir[0], -dir[1], -dir[2]];
    const k: Vec3 = [0, 0, 1];
    const towardK = normalize(sub(k, scale(toEarth, dot(k, toEarth))));
    const pole = normalize(add(scale(toEarth, Math.sin(b)), scale(towardK, Math.cos(b))));
    const u = normalize(sub(toEarth, scale(pole, dot(pole, toEarth)))); // sub-Earth direction, perpendicular to the pole
    const x = add(scale(u, Math.cos(l)), scale(cross(pole, u), -Math.sin(l)));
    return {
        dir,
        distKm: lib.dist_km,
        libLat: lib.elat,
        libLon: lib.elon,
        matrix: mat3Columns(x, cross(pole, x), pole),
        earthshine: earthshine(Astronomy.MoonPhase(date)),
    };
}
