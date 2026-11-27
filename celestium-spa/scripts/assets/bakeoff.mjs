// Texture bake-off (Gate 1 amendment A2): for each map and tier, WebP at a quality ladder versus
// KTX2 ETC1S versus KTX2 UASTC + zstd (mipmaps baked in, as KTX2 must ship them). Measures bytes on
// the wire (file size, and brotli for reference), encode time, VRAM, and error against the lossless
// tier master (PSNR on a crop with detail and over the whole map). Decode+upload time is measured in a
// browser by bakeoff-bench.mjs. Usage, from celestium-spa/:
//   node scripts/assets/bakeoff.mjs [--tiers 2k,4k] [--maps earthDay,moon] [--codecs webp,etc1s,uastc]
// Output: assets-src/bakeoff/ (candidates, untracked) and assets-src/bakeoff/results.json.
import { createRequire } from 'node:module';
import { brotliCompressSync, constants as zc } from 'node:zlib';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';
import { SRC, ensureDir, kb, readJson, writeJson } from './lib.mjs';
import { MAPS, loadMap, toWebp } from './maps.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const tiers = arg('--tiers', '2k,4k').split(',');
const maps = arg('--maps', Object.keys(MAPS).join(',')).split(',');
const codecs = arg('--codecs', 'webp,etc1s,uastc').split(',');
const WEBP_Q = [50, 65, 80, 90, 95, 98];
const OUT = path.join(SRC, 'bakeoff');
const RESULTS = path.join(OUT, 'results.json');

// The Basis transcoder (Apache-2.0, sha256 cross-checked against the npm registry copy of three@0.170.0)
// decodes our KTX2 files back to RGBA32 so the error is measured on what a GPU would receive.
// The package is "type": "module", so require() would treat the CommonJS wrapper as ESM: evaluate it
// with explicit module/exports instead.
const require = createRequire(import.meta.url);
const basisJs = path.join(SRC, 'basis-js', 'basis_transcoder.js');
const basisModule = { exports: {} };
new Function('module', 'exports', 'require', '__filename', '__dirname', await readFile(basisJs, 'utf8'))(
    basisModule, basisModule.exports, require, basisJs, path.dirname(basisJs));
const BASIS = basisModule.exports;
const basis = await BASIS({ wasmBinary: await readFile(path.join(SRC, 'basis-wasm', 'basis_transcoder.wasm')) });
basis.initializeBasis();
const cTFRGBA32 = 13;

function decodeKtx2(buf) {
    const f = new basis.KTX2File(new Uint8Array(buf));
    try {
        if (!f.isValid()) throw new Error('invalid ktx2');
        const width = f.getWidth(), height = f.getHeight();
        if (!f.startTranscoding()) throw new Error('startTranscoding failed');
        const dst = new Uint8Array(f.getImageTranscodedSizeInBytes(0, 0, 0, cTFRGBA32));
        if (!f.transcodeImage(dst, 0, 0, 0, cTFRGBA32, 0, -1, -1)) throw new Error('transcodeImage failed');
        return { width, height, channels: 4, data: Buffer.from(dst), levels: f.getLevels(), uastc: f.isUASTC() };
    } finally {
        f.close();
        f.delete();
    }
}

async function decodeWebp(buf) {
    const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, channels: info.channels, data };
}

// PSNR in dB between the reference map and a decoded image over a rectangle (fractions of the map).
// Greyscale maps compare channel 0. Colour compares RGB (alpha ignored).
function psnr(ref, test, rect) {
    const [u0, v0, du, dv] = rect;
    const x0 = Math.floor(u0 * ref.width), y0 = Math.floor(v0 * ref.height);
    const x1 = Math.min(ref.width, x0 + Math.ceil(du * ref.width)), y1 = Math.min(ref.height, y0 + Math.ceil(dv * ref.height));
    const nc = ref.channels === 1 ? 1 : 3;
    let se = 0, n = 0, max = 0;
    for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
            for (let c = 0; c < nc; c++) {
                const d = ref.data[(y * ref.width + x) * ref.channels + c] - test.data[(y * test.width + x) * test.channels + c];
                se += d * d; n++; if (Math.abs(d) > max) max = Math.abs(d);
            }
        }
    }
    const mse = se / n;
    return { psnr: mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse), maxErr: max };
}

// GPU memory of the uploaded texture with a full mip chain (4/3).
const vram = (codec, map, w, h) => {
    const base = codec === 'webp' ? (map.channels === 3 ? 4 : 1) : codec === 'uastc' ? 1 : 0.5; // RGBA8 / R8 | ASTC4x4 or BC7 | ETC2 or BC1
    return Math.round(w * h * base * (4 / 3));
};

const imageDecoder = async (buffer) => {
    const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data: new Uint8Array(data), width: info.width, height: info.height };
};

// Encoder input: an RGBA PNG (greyscale replicated so ETC1S/UASTC see identical channels).
async function toPng(map) {
    const rgb = map.channels === 1 ? sharp(map.data, { raw: { width: map.width, height: map.height, channels: 1 } }).toColourspace('srgb') : sharp(map.data, { raw: { width: map.width, height: map.height, channels: 3 } });
    return rgb.png({ compressionLevel: 1 }).toBuffer();
}

async function ktx2(map, spec, srgb) {
    const png = await toPng(map);
    const base = { generateMipmap: true, isKTX2File: true, isPerceptual: srgb, isSetKTX2SRGBTransferFunc: srgb, imageDecoder };
    const out = await encodeToKTX2(new Uint8Array(png), spec === 'etc1s'
        ? { ...base, isUASTC: false, qualityLevel: 128, compressionLevel: 2 }
        : { ...base, isUASTC: true, uastcLDRQualityLevel: 2, enableRDO: true, rdoQualityLevel: 1, needSupercompression: true });
    return Buffer.from(out);
}

const results = await readJson(RESULTS, []);
const have = (r) => results.some((x) => x.map === r.map && x.tier === r.tier && x.codec === r.codec && x.quality === r.quality);

for (const tier of tiers) {
    await ensureDir(path.join(OUT, tier));
    for (const name of maps) {
        const meta = MAPS[name];
        const ref = await loadMap(name, tier);
        const jobs = [];
        if (codecs.includes('webp')) for (const q of WEBP_Q) jobs.push({ codec: 'webp', quality: q });
        if (codecs.includes('etc1s')) jobs.push({ codec: 'etc1s', quality: 128 });
        if (codecs.includes('uastc')) jobs.push({ codec: 'uastc', quality: 2 });
        for (const job of jobs) {
            const key = { map: name, tier, ...job };
            if (have(key)) continue;
            const t0 = performance.now();
            const buf = job.codec === 'webp' ? await toWebp(ref, job.quality) : await ktx2(ref, job.codec, meta.srgb);
            const encodeMs = performance.now() - t0;
            const file = path.join(OUT, tier, `${name}.${job.codec}${job.codec === 'webp' ? '.q' + job.quality : ''}.${job.codec === 'webp' ? 'webp' : 'ktx2'}`);
            await writeFile(file, buf);
            const dec = job.codec === 'webp' ? await decodeWebp(buf) : decodeKtx2(buf);
            const crop = psnr(ref, dec, meta.crop);
            const full = psnr(ref, dec, [0, 0, 1, 1]);
            const row = {
                ...key, file: path.relative(OUT, file).replaceAll('\\', '/'), bytes: buf.length,
                brotliBytes: brotliCompressSync(buf, { params: { [zc.BROTLI_PARAM_QUALITY]: 5 } }).length,
                encodeMs: Math.round(encodeMs), psnrCrop: +crop.psnr.toFixed(2), maxErrCrop: crop.maxErr, psnrFull: +full.psnr.toFixed(2),
                vramBytes: vram(job.codec, meta, ref.width, ref.height), width: ref.width, height: ref.height, channels: ref.channels, levels: dec.levels ?? 1,
            };
            results.push(row);
            await writeJson(RESULTS, results);
            console.log(`${tier} ${name.padEnd(11)} ${(job.codec + (job.codec === 'webp' ? ' q' + job.quality : '')).padEnd(9)} ${kb(buf.length).padStart(10)}  psnr crop ${String(row.psnrCrop).padStart(5)} dB (max ${row.maxErrCrop})  enc ${(encodeMs / 1000).toFixed(1)} s`);
        }
    }
}
