// How many decorative faint stars show in the hero window: the same still with and without them (?faint=0), the
// difference counted as isolated bright points. Brief: at least ~400 at DPR 2 on the Sep 22 still, where the sky
// looked empty. node scripts/capture/faint-count.mjs [--base http://localhost:5199]
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function luma(query, w, h) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, reducedMotion: 'reduce' });   // no sway, twinkle or moving grain: the two stills differ only by the faint stars
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?gl=1&cap=1&intro=0&${query}`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    await page.waitForTimeout(2600);
    const png = await page.screenshot();
    await ctx.close();
    return sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
}

let failed = false;
for (const [name, q, w, h] of [['Sep 22 desktop', 't=2027-09-22T12:00:00Z', 1280, 800], ['Jun 21 desktop', 't=2027-06-21T12:00:00Z', 1280, 800], ['Sep 22 phone', 't=2027-09-22T12:00:00Z', 390, 844]]) {
    const a = await luma(q, w, h), b = await luma(`${q}&faint=0`, w, h);
    const W = a.info.width, H = a.info.height;
    const diff = new Uint8Array(W * H);
    for (let i = 0; i < diff.length; i++) diff[i] = Math.max(0, a.data[i] - b.data[i]);
    let count = 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const v = diff[y * W + x];
        if (v < 6) continue;
        let peak = true;
        for (let dy = -1; dy <= 1 && peak; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && diff[(y + dy) * W + x + dx] > v) { peak = false; break; }
        if (peak) count++;
    }
    const ok = count >= 400 || w < 500;                          // a phone window holds a quarter of the sky: counted, not gated
    if (!ok) failed = true;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (${w}x${h}@2x): ${count} faint stars visible (brighter than the same sky without them by 6 or more levels of 255)`);
}
await browser.close();
process.exit(failed ? 1 : 0);
