// Stills for Wave B (the planets): the default view on an ordinary night and on a spread-out one, a close conjunction (a crop,
// then the same with the dimmer planet chosen from the Menu), a retrograde-loop strip at the YEAR rate, the Menu's Wanderers
// at phone and desktop sizes, a Mirrored view, and phones with the edge markers of the planets beyond the cropped ring.
//   node scripts/capture/wave-b.mjs [--base http://localhost:5199] [--out ../docs/capture/wave-b] [--only default,conjunction,strip,menu,mirrored,phone]
// Output (gitignored): default-*.png, conjunction-*.png, strip-*.png, menu-*.png, mirrored-*.png, phone-*.png.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const ONLY = arg('--only', null);
const want = (k) => !ONLY || ONLY.split(',').includes(k);
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), arg('--out', '../../../docs/capture/wave-b'));
mkdirSync(OUT, { recursive: true });

const TODAY = '2026-11-29T12:00:00Z';          // Mars and Jupiter 5 degrees apart; Venus and Mercury in the morning sky; Saturn retrograde
const SPREAD = '2027-06-13T20:00:00Z';         // all five clear of the Sun and of each other
const CONJUNCTION = '2028-11-10T17:00:00Z';    // Venus and Jupiter 0.04 degrees apart, 32 degrees from the Sun

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(query, w, h, dpr, reduced = false) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, ...(reduced ? { reducedMotion: 'reduce' } : {}) });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?gl=1&intro=0&cap=1&tour=0&${query}`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    await page.waitForTimeout(1600);
    return { ctx, page, errors };
}
const bodies = async (page) => JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

async function sheet(name, items, cols, thumbW, thumbH) {
    const cells = await Promise.all(items.map(async (it, i) => {
        const img = await sharp(it.buf).resize(thumbW, thumbH, { fit: 'contain', background: '#05070f' }).png().toBuffer();
        const label = Buffer.from(`<svg width="${thumbW}" height="22"><text x="6" y="16" font-family="monospace" font-size="13" fill="#ffd9a0">${it.label}</text></svg>`);
        const cell = await sharp({ create: { width: thumbW, height: thumbH, channels: 3, background: '#05070f' } }).composite([{ input: img }, { input: label, top: thumbH - 22, left: 0 }]).png().toBuffer();
        return { input: cell, left: (i % cols) * (thumbW + 4), top: Math.floor(i / cols) * (thumbH + 4) };
    }));
    const rows = Math.ceil(items.length / cols);
    await sharp({ create: { width: cols * (thumbW + 4), height: rows * (thumbH + 4), channels: 3, background: '#111' } }).composite(cells).png().toFile(path.join(OUT, name));
    console.log('saved', path.join(OUT, name));
}
const crop = async (page, name, cx, cy, halfW, halfH, scale = 1) => {          // a CSS-px box round (cx, cy), taken from a 2x page
    const clip = { x: Math.max(0, Math.round(cx - halfW)), y: Math.max(0, Math.round(cy - halfH)), width: Math.round(2 * halfW), height: Math.round(2 * halfH) };
    const buf = await page.screenshot({ clip });
    await sharp(buf).resize(Math.round(clip.width * 2 * scale), null, { kernel: 'lanczos3' }).png().toFile(path.join(OUT, name));
    console.log('saved', path.join(OUT, name));
};

// ---- the default view -----------------------------------------------------------------------------------------------
if (want('default')) {
    for (const [tag, t, w, h] of [['today', TODAY, 1280, 800], ['spread', SPREAD, 1280, 800], ['today', TODAY, 390, 844]]) {
        const { ctx, page, errors } = await open(`t=${t}`, w, h, 2, true);
        await page.screenshot({ path: path.join(OUT, `default-${tag}-${w}x${h}.png`) });
        console.log(`default ${tag} ${w}x${h}`, errors.length ? `(console errors: ${errors.join(' | ')})` : '');
        await ctx.close();
    }
}

// ---- a close conjunction: Venus and Jupiter 0.04 degrees apart. The dimmer one's name gives way, unless it is chosen. -------------
if (want('conjunction')) {
    const { ctx, page, errors } = await open(`t=${CONJUNCTION}`, 1280, 800, 2, true);
    await page.screenshot({ path: path.join(OUT, 'conjunction-1280x800.png') });
    const b = await bodies(page);
    const v = b.planets.find((p) => p.n === 'Venus');
    await crop(page, 'conjunction-crop.png', v.x + 20, v.y, 130, 70, 1);
    await page.locator('[data-sky="menu-button"]').click();
    await page.locator('[data-wanderer="Jupiter"]').click();
    await page.waitForTimeout(900);
    await crop(page, 'conjunction-jupiter-chosen-crop.png', v.x + 20, v.y, 130, 70, 1);
    console.log('conjunction', errors.length ? `(console errors: ${errors.join(' | ')})` : '');
    await ctx.close();
}

// ---- a retrograde-loop strip at the YEAR rate: Jupiter and Mars from 29 November 2026 to the end of April 2027 --------------------
// Run one finds where the two travel on the screen; run two takes the frames of that part of the ring. The ring does not move in
// YEAR (the Earth is held), so the crop holds still while the planets walk the loops.
if (want('strip')) {
    const T0 = Date.parse(TODAY), STOP = T0 + 150 * 864e5;
    const run = async (onSample) => {
        const { ctx, page } = await open(`t=${TODAY}`, 1280, 800, 2);
        await page.locator('[data-sky="controls"] button', { hasText: 'YEAR' }).click();
        for (let i = 0; i < 600; i++) {
            const b = await bodies(page);
            if (await onSample(page, b)) break;
            if (b.t >= STOP) break;
            await page.waitForTimeout(60);
        }
        await ctx.close();
    };
    const box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    await run(async (page, b) => {
        for (const p of b.planets.filter((q) => q.n === 'Mars' || q.n === 'Jupiter')) {
            box.x0 = Math.min(box.x0, p.x); box.x1 = Math.max(box.x1, p.x); box.y0 = Math.min(box.y0, p.y); box.y1 = Math.max(box.y1, p.y);
        }
        return false;
    });
    const pad = 46;
    const clip = { x: Math.max(0, Math.round(box.x0 - pad)), y: Math.max(0, Math.round(box.y0 - pad)), width: Math.round(box.x1 - box.x0 + 2 * pad), height: Math.round(box.y1 - box.y0 + 2 * pad) };
    console.log('strip box', JSON.stringify(clip));
    const frames = [], every = 12 * 864e5;                       // a frame each time 12 days have gone by
    let next = T0;
    await run(async (page, b) => {
        if (b.t >= next) {
            frames.push({ buf: await page.screenshot({ clip }), label: day(b.t), t: b.t });
            next += every;
        }
        return frames.length >= 12;
    });
    const w = Math.max(220, clip.width), h = Math.max(160, clip.height);
    await sheet('strip-jupiter-mars-year.png', frames.map((f) => ({ buf: f.buf, label: f.label })), 6, w * 2, h * 2);
}

// ---- the Menu's Wanderers ----------------------------------------------------------------------------------------------------
if (want('menu')) {
    for (const [w, h] of [[390, 844], [1280, 800], [320, 568]]) {
        const { ctx, page, errors } = await open(`t=${TODAY}`, w, h, 2, true);
        await page.locator('[data-sky="menu-button"]').click();
        await page.locator('[data-wanderer="Saturn"]').waitFor();
        await page.locator('#sky-menu').evaluate((el) => { const row = el.querySelector('[data-wanderer="Mercury"]'); el.scrollTop = Math.max(0, row.offsetTop - 60); });
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `menu-wanderers-${w}x${h}.png`) });
        console.log(`menu ${w}x${h}`, errors.length ? `(console errors: ${errors.join(' | ')})` : '');
        await ctx.close();
    }
}

// ---- Mirrored -------------------------------------------------------------------------------------------------------------------
if (want('mirrored')) {
    const { ctx, page, errors } = await open(`t=${SPREAD}&hand=mirror`, 1280, 800, 2, true);
    await page.screenshot({ path: path.join(OUT, 'mirrored-spread-1280x800.png') });
    console.log('mirrored', errors.length ? `(console errors: ${errors.join(' | ')})` : '');
    await ctx.close();
}

// ---- a phone: the ring is cropped at the sides, so planets beyond the edge have their names stand there with an arrow ------------------
if (want('phone')) {
    for (const [tag, t, w, h] of [['today', TODAY, 390, 844], ['today', TODAY, 320, 568], ['spread', SPREAD, 390, 844]]) {
        const { ctx, page, errors } = await open(`t=${t}`, w, h, 2, true);
        await page.screenshot({ path: path.join(OUT, `phone-markers-${tag}-${w}x${h}.png`) });
        if (tag === 'today' && w === 390) {                      // the planet chosen in the Menu is the one marker in amber
            await page.locator('[data-sky="menu-button"]').click();
            await page.locator('[data-wanderer="Saturn"]').click();
            await page.waitForTimeout(800);
            await page.screenshot({ path: path.join(OUT, 'phone-markers-saturn-chosen-390x844.png') });
        }
        console.log(`phone ${tag} ${w}x${h}`, errors.length ? `(console errors: ${errors.join(' | ')})` : '');
        await ctx.close();
    }
}

await browser.close();
