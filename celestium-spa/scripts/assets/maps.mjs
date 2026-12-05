// Master to tier-sized raw pixels, shared by build.mjs and bakeoff.mjs so both measure the same thing.
import path from 'node:path';
import sharp from 'sharp';
import { SRC } from './lib.mjs';
import { makeClouds } from './clouds.mjs';
import { MOON } from './sources.mjs';

export const TIERS = { '2k': { width: 2048, height: 1024 }, '4k': { width: 4096, height: 2048 } };

// channels: 1 = greyscale (shader reads .r), 3 = colour. srgb: upload as SRGB8_ALPHA8 so mips filter in linear light.
export const MAPS = {
    earthDay: { channels: 3, srgb: true, label: 'Earth day (NASA Blue Marble NG, topo+bathy, Aug 2004)', crop: [0.46, 0.15, 0.13, 0.17] },
    earthLights: { channels: 1, srgb: false, label: 'Earth night lights (NASA Black Marble 2016)', crop: [0.46, 0.15, 0.13, 0.17] },
    clouds: { channels: 1, srgb: false, label: 'Clouds (procedural, flagged placeholder)', crop: [0.2, 0.3, 0.13, 0.17] },
    moon: { channels: 1, srgb: true, label: 'Moon (NASA LRO WAC mosaic via Moon Trek)', crop: [0.55, 0.30, 0.13, 0.17] },
    milkyWay: { channels: 3, srgb: true, label: 'Milky Way (ESO/S. Brunier panorama)', crop: [0.38, 0.40, 0.13, 0.17] },
};

const raw = (pipeline, channels) =>
    pipeline.raw().toBuffer({ resolveWithObject: true }).then(({ data, info }) => {
        if (info.channels !== channels) throw new Error(`expected ${channels} channels, got ${info.channels}`);
        return { width: info.width, height: info.height, channels, data };
    });

async function assembleMoon(tier) {
    const { zoom, cols, rows, tile } = MOON;
    const W = cols * tile, H = rows * tile;
    const full = Buffer.alloc(W * H);
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const t = await sharp(path.join(SRC, MOON.id, 'tiles', `${zoom}_${r}_${c}.jpg`)).greyscale().raw().toBuffer();
            for (let y = 0; y < tile; y++) t.copy(full, (r * tile + y) * W + c * tile, y * tile, (y + 1) * tile);
        }
    }
    // The Moon is ~80 px across: 1k is plenty for the 2k set, 2k for the 4k (Cinematic) set.
    const width = tier === '4k' ? 2048 : 1024, height = width / 2;
    const src = sharp(full, { raw: { width: W, height: H, channels: 1 } });
    return raw((width === W ? src : src.resize(width, height, { kernel: 'lanczos3' })).greyscale(), 1);
}

// Night lights: (1) clip the flat grey fill the VIIRS composite leaves on land (polar caps sit at
// 53/255), (2) bake a small glow around every light. A one-texel city averages to nothing once the
// Earth is minified 7:1 (it is ~140 px across on a laptop), so without the glow no lights survive.
async function glowLights(m) {
    const BLACK = 56;
    const lev = Buffer.alloc(m.data.length);
    for (let i = 0; i < lev.length; i++) lev[i] = Math.min(255, Math.max(0, ((m.data[i] - BLACK) * 255) / (255 - BLACK)));
    const sigma = 1.2 * (m.width / 2048);
    const blur = async (s) => {
        const { data, info } = await sharp(lev, { raw: { width: m.width, height: m.height, channels: 1 } })
            .blur(s).greyscale().raw().toBuffer({ resolveWithObject: true });
        if (info.channels !== 1) throw new Error(`blur returned ${info.channels} channels`);
        return data;
    };
    const [b1, b2] = await Promise.all([blur(sigma), blur(sigma * 2.6)]);
    const out = Buffer.alloc(lev.length);
    for (let i = 0; i < out.length; i++) out[i] = Math.min(255, lev[i] + 4 * b1[i] + 9 * b2[i]);
    return { ...m, data: out };
}

export async function loadMap(name, tier) {
    const { width, height } = TIERS[tier];
    const resize = (p) => p.resize(width, height, { fit: 'fill', kernel: 'lanczos3' });
    switch (name) {
        case 'earthDay':
            return raw(resize(sharp(path.join(SRC, 'earth-day', 'world.topo.bathy.200408.3x5400x2700.jpg'))).removeAlpha().toColourspace('srgb'), 3);
        case 'earthLights':
            return glowLights(await raw(resize(sharp(path.join(SRC, 'earth-lights', 'BlackMarble_2016_3km.jpg'), { limitInputPixels: false })).greyscale(), 1));
        case 'milkyWay': {
            // Always 2k, both sets. The sky behind the Earth is magnified ~9x, so the photographic stars would
            // smear into blobs: a median removes point sources and keeps the dust lanes, a touch of blur hides
            // the rest, and a galactic-latitude mask drops everything that is not part of the band (the
            // Magellanic Clouds and other smudges read as lens dirt). The catalogue points draw the stars.
            const m = await raw(sharp(path.join(SRC, 'milkyway', 'eso0932a.jpg')).resize(2048, 1024, { fit: 'fill', kernel: 'lanczos3' })
                .removeAlpha().toColourspace('srgb').median(5).blur(0.6), 3);
            const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
            for (let y = 0; y < m.height; y++) {
                const keep = smooth(26, 12, Math.abs((0.5 - (y + 0.5) / m.height) * 180)); // |b|: full below 12 degrees, gone by 26
                for (let x = 0; x < m.width * 3; x++) m.data[y * m.width * 3 + x] *= keep;
            }
            return m;
        }
        case 'moon':
            return assembleMoon(tier);
        case 'clouds':
            return { width, height, channels: 1, data: Buffer.from(makeClouds(width, height)) };
        default:
            throw new Error('unknown map ' + name);
    }
}

// WebP from raw pixels. Greyscale maps go through as one channel (no chroma to spend bits on).
export function toWebp(map, quality, { effort = 6 } = {}) {
    return sharp(map.data, { raw: { width: map.width, height: map.height, channels: map.channels } })
        .webp({ quality, effort, smartSubsample: map.channels === 3 })
        .toBuffer();
}
