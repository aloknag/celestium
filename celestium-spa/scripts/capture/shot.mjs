// Take stills of the landing through Edge (playwright-core). From celestium-spa/:
//   node scripts/capture/shot.mjs --url "http://localhost:5199/?gl=1&t=2026-11-27T16:30:00Z" --out out.png
//        [--w 1280 --h 800 --dpr 2] [--wait ready|ms] [--clip x,y,w,h] [--console] [--headed]
// Waits for the GPU canvas to report ready (data-gl-ready) unless --wait gives milliseconds.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdirSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const url = arg('--url', 'http://localhost:5173/?gl=1');
const out = path.resolve(arg('--out', 'shot.png'));
const w = +arg('--w', 1280), h = +arg('--h', 800), dpr = +arg('--dpr', 1);
const wait = arg('--wait', 'ready');
const clip = arg('--clip', null);
mkdirSync(path.dirname(out), { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: !process.argv.includes('--headed') });
const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
if (wait === 'ready') {
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 30000 }).catch(() => logs.push('[shot] GPU canvas never reported ready'));
    await page.waitForTimeout(1600); // dip (400 ms) + fade (500 ms) + texture fade-in (800 ms)
} else {
    await page.waitForTimeout(+wait);
}
await page.screenshot({ path: out, ...(clip ? { clip: Object.fromEntries(clip.split(',').map((v, i) => [['x', 'y', 'width', 'height'][i], +v])) } : {}) });
if (process.argv.includes('--console') || logs.some((l) => l.startsWith('[error]') || l.startsWith('[pageerror]'))) console.log(logs.join('\n'));
await browser.close();
console.log('saved', out);
