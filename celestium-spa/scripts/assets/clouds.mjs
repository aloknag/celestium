// Procedural planetary cloud cover. A FLAGGED PLACEHOLDER (docs/ASSETS.md): no NASA equirectangular
// cloud composite was reachable (the Earth Observatory cloud map is a Mollweide feature image with
// coastlines drawn on it). The pattern is ours: domain-warped fractal noise sampled on the sphere, so
// there is no seam and no polar pinch, shaped by a latitude profile of the real circulation (wet
// equatorial belt, dry subtropics, stormy mid-latitudes). Deterministic for a given seed.

function mulberry32(a) {
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Improved Perlin noise in 3D, range about [-1, 1].
function makeNoise3(seed) {
    const rnd = mulberry32(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    const perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (a, b, t) => a + t * (b - a);
    const grad = (h, x, y, z) => {
        h &= 15;
        const u = h < 8 ? x : y;
        const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
        return (h & 1 ? -u : u) + (h & 2 ? -v : v);
    };
    return (x, y, z) => {
        const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
        const X = fx & 255, Y = fy & 255, Z = fz & 255;
        x -= fx; y -= fy; z -= fz;
        const u = fade(x), v = fade(y), w = fade(z);
        const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
        const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
        return lerp(
            lerp(lerp(grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z), u),
                 lerp(grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z), u), v),
            lerp(lerp(grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1), u),
                 lerp(grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1), u), v), w);
    };
}

const gauss = (x) => Math.exp(-x * x);
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Mean cloud fraction by absolute latitude (degrees).
export const coverageAt = (absLat) =>
    0.40 + 0.22 * gauss(absLat / 9) + 0.22 * gauss((absLat - 52) / 13) - 0.16 * gauss((absLat - 24) / 8) + 0.08 * gauss((absLat - 80) / 10);

// Returns width*height bytes, 0 = clear, 255 = dense cloud.
export function makeClouds(width, height, seed = 7) {
    const warpA = makeNoise3(seed), warpB = makeNoise3(seed + 1), warpC = makeNoise3(seed + 2);
    const big = makeNoise3(seed + 3), fine = makeNoise3(seed + 4), core = makeNoise3(seed + 5);
    const out = new Uint8Array(width * height);
    const stretch = 2.3;           // squeeze north-south so features elongate east-west into bands
    const fbm = (n, x, y, z, octaves, gain) => {
        let amp = 0.5, freq = 1, sum = 0, norm = 0;
        for (let o = 0; o < octaves; o++) {
            sum += amp * n(x * freq, y * freq, z * freq);
            norm += amp;
            amp *= gain;
            freq *= 2.02;
        }
        return sum / norm;
    };
    for (let y = 0; y < height; y++) {
        const lat = (0.5 - (y + 0.5) / height) * Math.PI;
        const cl = Math.cos(lat), sl = Math.sin(lat);
        const cover = coverageAt(Math.abs(lat) * 180 / Math.PI);
        const threshold = 0.5 + (0.5 - cover) * 0.85 - 0.06;
        for (let x = 0; x < width; x++) {
            const lon = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
            const px = cl * Math.cos(lon), py = cl * Math.sin(lon), pz = sl * stretch;
            // gentle swirl, then weather systems (large) plus wisps (fine) plus a thickness field
            const w = 1.3;
            const qx = px + 0.30 * warpA(px * w + 10, py * w, pz * w);
            const qy = py + 0.30 * warpB(px * w, py * w + 20, pz * w);
            const qz = pz + 0.30 * warpC(px * w, py * w, pz * w + 30);
            const systems = fbm(big, qx * 1.7, qy * 1.7, qz * 1.7, 5, 0.52);
            const wisps = fbm(fine, qx * 8, qy * 8, qz * 5, 5, 0.58);
            const v = 0.5 + 1.1 * systems + 0.5 * wisps;
            let d = smoothstep(threshold - 0.20, threshold + 0.28, v);
            d = Math.pow(d, 1.35) * (0.72 + 0.28 * core(qx * 4, qy * 4, qz * 3));
            out[y * width + x] = Math.round(255 * Math.min(1, d));
        }
    }
    return out;
}
