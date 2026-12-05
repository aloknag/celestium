// Stills for Wave D (System): oblique and top-down, a Mars retrograde with its sight line (one still, and the loop as a
// strip of dates), the phone, five chips at 320 px, and the move there as a strip.
//   node scripts/capture/wave-d.mjs [--base http://localhost:5199] [--out ../docs/capture/wave-d] [--only oblique,top,retro,phone,strip]
// Output (gitignored): *.png in the out folder.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const ONLY = arg('--only', null);
const want = (k) => !ONLY || ONLY.split(',').includes(k);
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), arg('--out', '../../../docs/capture/wave-d'));
mkdirSync(OUT, { recursive: true });

const NOW = '2027-01-06T19:00:00Z';
const OPPOSITION = '2027-02-19T16:00:00Z';          // Mars
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

async function open(query, w = 1280, h = 800, dpr = 1) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?gl=1&intro=0&cap=1&tour=0&${query}`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    await page.waitForTimeout(2200);
    return { ctx, page };
}
const bodies = async (page) => JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
async function tapPlanet(page, name) {
    const p = (await bodies(page)).planets.find((q) => q.n === name);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(900);
}
async function still(name, query, w, h, dpr, then) {
    const { ctx, page } = await open(query, w, h, dpr);
    if (then) await then(page);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    await ctx.close();
}
async function sheet(name, bufs, cols, W, H) {
    const cells = await Promise.all(bufs.map(async (b, i) => ({ input: await sharp(b).resize(W, H).png().toBuffer(), left: (i % cols) * (W + 4), top: Math.floor(i / cols) * (H + 4) })));
    const rows = Math.ceil(bufs.length / cols);
    await sharp({ create: { width: cols * W + (cols - 1) * 4, height: rows * H + (rows - 1) * 4, channels: 3, background: '#2a3050' } }).composite(cells).png().toFile(path.join(OUT, `${name}.png`));
}

if (want('oblique')) await still('system-oblique', `frame=system&t=${NOW}`);
if (want('top')) await still('system-topdown', `frame=system&pitch=90&t=${NOW}`);
if (want('retro')) {
    await still('mars-opposition', `frame=system&t=${OPPOSITION}`, 1280, 800, 1, (page) => tapPlanet(page, 'Mars'));
    const shots = [];
    for (const t of ['2026-12-10', '2027-01-10', '2027-02-19', '2027-04-01', '2027-05-10']) {
        const { ctx, page } = await open(`frame=system&t=${t}T12:00:00Z`);
        await tapPlanet(page, 'Mars');
        shots.push(await page.screenshot());
        await ctx.close();
    }
    await sheet('mars-retrograde-strip', shots, 3, 426, 266);       // forward, the station, opposition, the other station, forward
}
if (want('phone')) {
    await still('phone-system', `frame=system&t=${NOW}`, 390, 844, 2);
    await still('phone-320', `frame=system&t=${NOW}`, 320, 568, 2);
    await still('phone-mars', `frame=system&t=${OPPOSITION}`, 390, 844, 2, (page) => tapPlanet(page, 'Mars'));
}
if (want('strip')) {                                             // Float to System: the browser's screencast
    const { ctx, page } = await open(`t=${NOW}`);
    const cdp = await ctx.newCDPSession(page);
    const shots = [];
    cdp.on('Page.screencastFrame', (f) => {
        shots.push({ at: f.metadata.timestamp * 1000, buf: Buffer.from(f.data, 'base64') });
        cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 640, maxHeight: 400, everyNthFrame: 1 });
    await page.waitForTimeout(400);
    const t0 = Date.now();
    await page.locator('[data-sky="frames"] button', { hasText: 'SYSTEM' }).click();
    await page.waitForTimeout(2100);
    await cdp.send('Page.stopScreencast');
    const wanted = [-50, 250, 500, 700, 900, 1150, 1400, 1900];
    const pick = wanted.map((ms) => shots.reduce((best, s) => (Math.abs(s.at - t0 - ms) < Math.abs(best.at - t0 - ms) ? s : best)));
    await sheet('strip-float-to-system', pick.map((s) => s.buf), 4, 320, 200);
    console.log(`strip: ${shots.length} frames, picked at ${pick.map((s) => Math.round(s.at - t0)).join(' ')} ms from the tap`);
    await ctx.close();
}

await browser.close();
console.log(`stills in ${OUT}; console errors: ${errors.length ? errors.slice(0, 5).join(' | ') : 'none'}`);
