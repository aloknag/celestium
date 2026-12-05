// Stills for the checkpoint after the composition pass (T4b): Float / Stand / Dial at DPR 2 for desktop and
// phone, the four seasonal Float frames, and DPR 3 close crops (Earth terminator, Moon earthshine, Sun on the
// ring). All use ?cap=1 so a fixed ?t= reads as live (no SIMULATED badge). Output: docs/capture/t4b/
// (gitignored). From celestium-spa/, with the dev server or a preview running:
//   node scripts/capture/hero.mjs [--base http://localhost:5199] [--only seasons|main|crops]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const ONLY = arg('--only', null);
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'capture', 't4b');
mkdirSync(OUT, { recursive: true });

const T = '2026-11-27T16:30:00Z';          // Europe on the terminator, Sun in Scorpius, waning gibbous Moon
const T_NOON = '2026-11-27T11:30:00Z';     // the user's local noon: the Sun is "overhead" in the sentence
const T_MOON = '2026-12-11T23:00:00Z';     // two days after new Moon, the user's midnight: the Stand camera is on the night side and sees the Moon's Earth-facing face, lit by earthshine only
const SEASONS = [['mar20', '2027-03-20T12:00:00Z'], ['jun21', '2027-06-21T12:00:00Z'], ['sep22', '2027-09-22T12:00:00Z'], ['dec21', '2027-12-21T12:00:00Z']];

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(query, w, h, dpr) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?gl=1&cap=1&${query}`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 40000 });
    await page.waitForTimeout(2200);       // 400 ms dip + 500 ms fade + 800 ms texture fade-in, and a published frame
    return { ctx, page, errors };
}

async function still(name, query, w, h, dpr = 2) {
    const { ctx, page, errors } = await open(query, w, h, dpr);
    const file = path.join(OUT, `${name}@${dpr}x.png`);
    await page.screenshot({ path: file });
    const heading = JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies')).heading;
    console.log('saved', file, JSON.stringify(heading), errors.length ? `(console errors: ${errors.join(' | ')})` : '');
    await ctx.close();
}

if (!ONLY || ONLY === 'main') {
    for (const [w, h] of [[1280, 800], [390, 844]]) {
        await still(`float-${w}x${h}`, `t=${T}`, w, h);
        await still(`stand-${w}x${h}`, `frame=stand&t=${T}`, w, h);
        await still(`dial-${w}x${h}`, `frame=dial&t=${T}`, w, h);
    }
    await still('stand-noon-1280x800', `frame=stand&t=${T_NOON}`, 1280, 800);
    await still('stand-noon-390x844', `frame=stand&t=${T_NOON}`, 390, 844);
}
if (!ONLY || ONLY === 'seasons') {
    for (const [tag, iso] of SEASONS) {
        await still(`season-${tag}-1280x800`, `t=${iso}`, 1280, 800);
        await still(`season-${tag}-390x844`, `t=${iso}`, 390, 844);
    }
}
if (!ONLY || ONLY === 'crops') {
    const crops = [
        ['crop-earth-terminator', `t=${T}`, (b) => ({ cx: b.earth.x, cy: b.earth.y, half: b.earth.r * 1.3 })],
        ['crop-moon-earthshine', `frame=stand&t=${T_MOON}`, (b) => ({ cx: b.moon.x, cy: b.moon.y, half: Math.max(46, b.moon.r * 3.2) })],
        ['crop-sun-on-ring', `t=${T}`, (b) => ({ cx: b.sun.x, cy: b.sun.y, half: 110 })],
    ];
    for (const [name, query, rect] of crops) {
        const { ctx, page, errors } = await open(query, 1280, 800, 3);
        const bodies = JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
        const r = rect(bodies);
        const file = path.join(OUT, `${name}@3x.png`);
        await page.screenshot({ path: file, clip: { x: Math.max(0, r.cx - r.half), y: Math.max(0, r.cy - r.half), width: r.half * 2, height: r.half * 2 } });
        console.log('saved', file, errors.length ? `(console errors: ${errors.join(' | ')})` : '');
        await ctx.close();
    }
}
await browser.close();
