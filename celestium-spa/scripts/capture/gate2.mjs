// Look-dev stills for Gate 2 (static, no scrub): Float / Stand / Dial at DPR 2 for desktop and phone,
// a mirrored Float, a Milky Way frame, and DPR 3 close crops (Earth terminator, Moon with earthshine,
// Sun on the ring). Output: docs/capture/gate2/ (gitignored). From celestium-spa/, with the dev
// server or a preview running:  node scripts/capture/gate2.mjs [--base http://localhost:5199]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'capture', 'gate2');
mkdirSync(OUT, { recursive: true });

const T = '2026-11-27T16:30:00Z';          // Europe on the terminator, Sun in Scorpius, waning gibbous Moon
const T_MOON = '2026-12-11T17:00:00Z';     // two days after new Moon: a thin crescent, strong earthshine
const T_MW = '2027-07-02T20:00:00Z';       // the Milky Way band is behind the Earth in the default pose

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(query, w, h, dpr) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?gl=1&${query}`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 40000 });
    await page.waitForTimeout(1800); // 400 ms dip + 500 ms fade + 800 ms texture fade-in
    return { ctx, page, errors };
}

const stills = [
    ['float-1280x800', `t=${T}`, 1280, 800],
    ['stand-1280x800', `frame=stand&t=${T}`, 1280, 800],
    ['dial-1280x800', `frame=dial&t=${T}`, 1280, 800],
    ['float-mirror-1280x800', `hand=mirror&t=${T}`, 1280, 800],
    ['stand-near-1280x800', `frame=stand&stand=near&t=${T}`, 1280, 800],
    ['stand-noon-far-1280x800', `frame=stand&t=2026-11-27T11:30:00Z`, 1280, 800],
    ['stand-noon-near-1280x800', `frame=stand&stand=near&t=2026-11-27T11:30:00Z`, 1280, 800],
    ['milkyway-float-1280x800', `t=${T_MW}`, 1280, 800],
    ['float-390x844', `t=${T}`, 390, 844],
    ['stand-390x844', `frame=stand&t=${T}`, 390, 844],
    ['dial-390x844', `frame=dial&t=${T}`, 390, 844],
];
for (const [name, query, w, h] of stills) {
    const { ctx, page, errors } = await open(query, w, h, 2);
    const file = path.join(OUT, `${name}@2x.png`);
    await page.screenshot({ path: file });
    console.log('saved', file, errors.length ? `(console errors: ${errors.join(' | ')})` : '');
    await ctx.close();
}

// Close crops at DPR 3. The renderer publishes body positions (CSS px) on the canvas.
const crops = [
    ['crop-earth-terminator', `t=${T}`, (b) => ({ cx: b.earth.x, cy: b.earth.y, half: b.earth.r * 1.55 })],
    ['crop-moon-earthshine', `t=${T_MOON}`, (b) => ({ cx: b.moon.x, cy: b.moon.y, half: Math.max(46, b.moon.r * 3.2) })],
    ['crop-sun-on-ring', `t=${T}`, (b) => ({ cx: b.sun.x, cy: b.sun.y, half: 110 })],
];
for (const [name, query, rect] of crops) {
    const { ctx, page, errors } = await open(query, 1280, 800, 3);
    const bodies = JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
    const r = rect(bodies);
    const file = path.join(OUT, `${name}@3x.png`);
    await page.screenshot({ path: file, clip: { x: Math.max(0, r.cx - r.half), y: Math.max(0, r.cy - r.half), width: r.half * 2, height: r.half * 2 } });
    console.log('saved', file, JSON.stringify(bodies), errors.length ? `(console errors: ${errors.join(' | ')})` : '');
    await ctx.close();
}
await browser.close();
