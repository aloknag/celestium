// Build the runtime textures and star catalogue from assets-src/. From celestium-spa/:
//   node scripts/assets/build.mjs [--tier 2k|4k|all] [--preview]
// Output: public/tex/<tier>/<name>.<hash8>.webp, public/data/stars.<hash8>.bin and the manifests.
// public/tex/2k and manifest.json are committed (small); the 4k tier is gitignored and regenerated here.
// --preview also writes PNGs of the masters to assets-src/preview/ for a look at orientation.
import { readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { OUT_DATA, OUT_TEX, SRC, ensureDir, kb, sha256, writeJson } from './lib.mjs';
import { MAPS, TIERS, loadMap, toWebp } from './maps.mjs';
import { makeFaintStars } from './faint.mjs';
import { packStars, readBsc } from './stars.mjs';

// WebP quality per map, chosen by the bake-off (docs/ASSETS.md). Greyscale maps tolerate less.
export const QUALITY = { earthDay: 90, earthLights: 80, clouds: 80, moon: 80, milkyWay: 94 };

const arg = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : undefined; };
const tiers = (arg('--tier') ?? 'all') === 'all' ? Object.keys(TIERS) : [arg('--tier')];
const preview = process.argv.includes('--preview');

const manifestFor = async (tier) => {
    const dir = path.join(OUT_TEX, tier);
    await rm(dir, { recursive: true, force: true });
    await ensureDir(dir);
    const files = {};
    for (const name of Object.keys(MAPS)) {
        const map = await loadMap(name, tier);
        if (preview) {
            await ensureDir(path.join(SRC, 'preview'));
            await sharp(map.data, { raw: { width: map.width, height: map.height, channels: map.channels } }).png().toFile(path.join(SRC, 'preview', `${name}_${tier}.png`));
        }
        const webp = await toWebp(map, QUALITY[name]);
        const file = `${name}.${sha256(webp).slice(0, 8)}.webp`;
        await writeFile(path.join(dir, file), webp);
        files[name] = { file: `${tier}/${file}`, bytes: webp.length, width: map.width, height: map.height, channels: map.channels, srgb: MAPS[name].srgb, quality: QUALITY[name] };
        console.log(`${tier} ${name.padEnd(12)} ${kb(webp.length).padStart(10)}  ${map.width}x${map.height}`);
    }
    return files;
};

await ensureDir(OUT_TEX);
await ensureDir(OUT_DATA);

// Stars (tier independent).
const old = (await readdir(OUT_DATA).catch(() => [])).filter((f) => /^(stars|faint)\..*\.bin$/.test(f));
for (const f of old) await rm(path.join(OUT_DATA, f));
const stars = packStars(await readBsc(path.join(SRC, 'bsc5p', 'bsc5p.vot')));
const starFile = `stars.${sha256(stars.buf).slice(0, 8)}.bin`;
await writeFile(path.join(OUT_DATA, starFile), stars.buf);
console.log(`stars ${stars.count} (${stars.dropped} dropped) ${kb(stars.buf.length)}  brightest ${stars.brightest.vmag} faintest ${stars.faintest.vmag}`);
const faint = makeFaintStars(await loadMap('milkyWay', '2k'));
const faintFile = `faint.${sha256(faint.buf).slice(0, 8)}.bin`;
await writeFile(path.join(OUT_DATA, faintFile), faint.buf);
console.log(`faint ${faint.count} decorative stars ${kb(faint.buf.length)}`);

const generated = new Date().toISOString().slice(0, 10);
for (const tier of tiers) {
    const files = await manifestFor(tier);
    const manifest = { version: 1, generated, tier, stars: { file: `../data/${starFile}`, count: stars.count }, faintStars: { file: `../data/${faintFile}`, count: faint.count, decorative: true }, maps: files };
    await writeJson(path.join(OUT_TEX, tier === '2k' ? 'manifest.json' : `manifest.${tier}.json`), manifest);
    const total = Object.values(files).reduce((a, f) => a + f.bytes, 0);
    console.log(`== ${tier}: ${kb(total)} total (${(total / 1048576).toFixed(2)} MB)`);
}
