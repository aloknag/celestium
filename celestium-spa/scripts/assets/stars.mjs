// BSC5P (Yale Bright Star Catalogue, 5th ed. preliminary) from the HEASARC VOTable (binary,
// big-endian rows of: short hr, double ra, double dec, float vmag, float bv_color; 26 bytes each)
// into a compact file the renderer streams straight into a vertex buffer.
//
// stars.bin layout (little-endian), brightest first:
//   uint32 count
//   per star, 8 bytes: int16 x, y, z (unit vector in J2000 equatorial coordinates, x32767),
//                      uint8 mag  (round((vmag + 2) * 20): -2.0 .. 10.7 in 0.05 steps),
//                      uint8 col  (round((B-V + 0.5) * 100): -0.5 .. 2.0 in 0.01 steps)
import { readFile } from 'node:fs/promises';

export const STAR_ROW = 26;

export async function readBsc(votFile) {
    const xml = await readFile(votFile, 'utf8');
    const m = /<STREAM[^>]*encoding="base64"[^>]*>([\s\S]*?)<\/STREAM>/.exec(xml);
    if (!m) throw new Error('no base64 STREAM in the VOTable');
    const raw = Buffer.from(m[1].replace(/\s+/g, ''), 'base64');
    if (raw.length % STAR_ROW !== 0) throw new Error(`stream length ${raw.length} is not a multiple of ${STAR_ROW}`);
    const stars = [];
    for (let o = 0; o < raw.length; o += STAR_ROW) {
        stars.push({
            hr: raw.readInt16BE(o),
            ra: raw.readDoubleBE(o + 2),
            dec: raw.readDoubleBE(o + 10),
            vmag: raw.readFloatBE(o + 18),
            bv: raw.readFloatBE(o + 22),
        });
    }
    return stars;
}

export function packStars(stars) {
    const good = stars.filter((s) => Number.isFinite(s.ra) && Number.isFinite(s.dec) && Number.isFinite(s.vmag))
        .sort((a, b) => a.vmag - b.vmag);
    const buf = Buffer.alloc(4 + good.length * 8);
    buf.writeUInt32LE(good.length, 0);
    const clampU8 = (v) => Math.min(255, Math.max(0, Math.round(v)));
    good.forEach((s, i) => {
        const ra = (s.ra * Math.PI) / 180, dec = (s.dec * Math.PI) / 180;
        const o = 4 + i * 8;
        buf.writeInt16LE(Math.round(Math.cos(dec) * Math.cos(ra) * 32767), o);
        buf.writeInt16LE(Math.round(Math.cos(dec) * Math.sin(ra) * 32767), o + 2);
        buf.writeInt16LE(Math.round(Math.sin(dec) * 32767), o + 4);
        buf.writeUInt8(clampU8((s.vmag + 2) * 20), o + 6);
        buf.writeUInt8(Number.isFinite(s.bv) ? clampU8((s.bv + 0.5) * 100) : 70, o + 7); // unknown colour: near white
    });
    return { buf, count: good.length, dropped: stars.length - good.length, brightest: good[0], faintest: good[good.length - 1] };
}
