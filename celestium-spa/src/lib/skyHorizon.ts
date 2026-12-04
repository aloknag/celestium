// Where things are for someone standing at the pin: the local east, north and up expressed in the scene frame (the true
// ecliptic of date), taken from the Earth orientation the scene already computes, so the sidereal turn and the tilt are the
// same ones the globe is drawn with. Altitude is above the horizon, azimuth from north through east. No refraction.
import { geoToEarthFixed } from './skyGl';
import { dot, mat3Apply, normalize } from './vec';
import type { Mat3, Vec3 } from './vec';

const RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371.0088;

export interface Horizon { east: Vec3; north: Vec3; up: Vec3 }     // unit vectors, scene frame
export interface AltAz { alt: number; az: number }                 // degrees

// earth: Earth-fixed to scene (earthOrientation().matrix). Latitude is the geodetic one, so up is the local vertical.
export function horizonFrame(earth: Mat3, latDeg: number, lonDeg: number): Horizon {
    const la = latDeg * RAD, lo = lonDeg * RAD;
    return {
        east: mat3Apply(earth, [-Math.sin(lo), Math.cos(lo), 0]),
        north: mat3Apply(earth, [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)]),
        up: mat3Apply(earth, geoToEarthFixed(latDeg, lonDeg)),
    };
}

export function altAz(h: Horizon, dir: Vec3): AltAz {
    const az = Math.atan2(dot(dir, h.east), dot(dir, h.north)) / RAD;
    return { alt: Math.asin(Math.min(1, Math.max(-1, dot(dir, h.up)))) / RAD, az: (az + 360) % 360 };
}

export function horizonDir(h: Horizon, altDeg: number, azDeg: number): Vec3 {
    const c = Math.cos(altDeg * RAD), e = c * Math.sin(azDeg * RAD), n = c * Math.cos(azDeg * RAD), u = Math.sin(altDeg * RAD);
    return [h.east[0] * e + h.north[0] * n + h.up[0] * u, h.east[1] * e + h.north[1] * n + h.up[1] * u, h.east[2] * e + h.north[2] * n + h.up[2] * u];
}

// A direction and distance from the centre of the Earth, seen from the surface instead (spherical Earth). It matters for
// the Moon, about a degree at the horizon; the Sun and planets move by well under a hundredth.
export function topocentric(dir: Vec3, distKm: number, up: Vec3): Vec3 {
    return normalize([dir[0] * distKm - up[0] * EARTH_RADIUS_KM, dir[1] * distKm - up[1] * EARTH_RADIUS_KM, dir[2] * distKm - up[2] * EARTH_RADIUS_KM]);
}
