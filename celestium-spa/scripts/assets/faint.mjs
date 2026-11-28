// Decorative faint stars, magnitudes 7 to 10: NOT a catalogue. The real catalogue (BSC5P, V < 6.5) leaves
// only ~90 stars in the camera's 30 degree window, so the sky looks bare; this fills it with seeded,
// plausible stars, denser along the Milky Way. They are flagged "decorative, not catalogued" in
// docs/ASSETS.md and never presented as real positions. Same packed format as stars.mjs.
import * as Astronomy from 'astronomy-engine';

export const MW_GC_U = 0.49; // u of the galactic centre in the panorama; src/gl/scene.ts uses the same value

function mulberry32(a) {
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// mw: the processed Milky Way map (RGB, equirectangular in galactic coordinates). bandShare of the stars
// follow its brightness, the rest are spread evenly over the sphere.
export function makeFaintStars(mw, { seed = 11, count = 14000, bandShare = 0.55 } = {}) {
    const rnd = mulberry32(seed);
    const { width: W, height: H, data, channels } = mw;
    // cumulative weight per pixel: brightness^1.5 times the pixel's solid angle (cos latitude)
    const cdf = new Float64Array(W * H);
    let acc = 0;
    for (let y = 0; y < H; y++) {
        const cosb = Math.cos(((0.5 - (y + 0.5) / H) * Math.PI));
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * channels;
            const lum = (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / 255;
            acc += (Math.pow(lum, 1.5) + 0.002) * cosb;
            cdf[y * W + x] = acc;
        }
    }
    const rot = Astronomy.Rotation_GAL_EQJ();
    const toEqj = (g) => { // rot.rot[c] is the image of basis vector c: sum the rows scaled by the galactic components
        const r = rot.rot;
        return [0, 1, 2].map((k) => r[0][k] * g[0] + r[1][k] * g[1] + r[2][k] * g[2]);
    };
    const slope = 0.36, span = 3.2;
    const buf = Buffer.alloc(4 + count * 8);
    buf.writeUInt32LE(count, 0);
    const u8 = (v) => Math.min(255, Math.max(0, Math.round(v)));
    for (let n = 0; n < count; n++) {
        let v; // unit vector in J2000 equatorial coordinates
        if (rnd() < bandShare) {
            const target = rnd() * acc;
            let lo = 0, hi = cdf.length - 1;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < target) lo = mid + 1; else hi = mid; }
            const px = (lo % W) + rnd(), py = Math.floor(lo / W) + rnd();
            const l = (MW_GC_U - px / W) * 2 * Math.PI, b = (0.5 - py / H) * Math.PI;
            v = toEqj([Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]);
        } else {
            const z = 2 * rnd() - 1, phi = 2 * Math.PI * rnd(), s = Math.sqrt(1 - z * z);
            v = [s * Math.cos(phi), s * Math.sin(phi), z];
        }
        const mag = 7 + Math.log10(1 + rnd() * (Math.pow(10, slope * span) - 1)) / slope; // many more faint than bright
        const bv = Math.min(1.7, Math.max(-0.1, 0.65 + 0.4 * (rnd() + rnd() + rnd() - 1.5)));
        const o = 4 + n * 8;
        buf.writeInt16LE(Math.round(v[0] * 32767), o);
        buf.writeInt16LE(Math.round(v[1] * 32767), o + 2);
        buf.writeInt16LE(Math.round(v[2] * 32767), o + 4);
        buf.writeUInt8(u8((mag + 2) * 20), o + 6);
        buf.writeUInt8(u8((bv + 0.5) * 100), o + 7);
    }
    return { buf, count };
}
