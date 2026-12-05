// Frame rate of the move into and out of System, at 390x844@2 under CPU throttle: the page's own frame timestamps, from the
// tap on the chip. The first frames after the tap (the browser answering it, the first System frame's one-off work) are given
// as "tap to motion"; the frame rate is over the 1.5 s of the move that follows.
//   node scripts/perf/morph-fps.mjs [--base http://localhost:5199] [--throttle 4] [--runs 5] [--out file.json]
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const RATE = +arg('--throttle', 4);
const RUNS = +arg('--runs', 5);
const OUT = arg('--out', null);

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const rows = [];
for (let run = 1; run <= RUNS; run++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
    await page.goto(`${BASE}/?gl=1&q=standard&intro=0&tour=0`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 90000 });
    await page.waitForTimeout(3000);                                 // texture fade-in, warm-up, System's orbits sampled in idle
    for (const chip of ['SYSTEM', 'FLOAT']) {
        const r = await page.evaluate((name) => new Promise((done) => {
            const button = [...document.querySelectorAll('[data-sky="frames"] button')].find((b) => b.textContent.trim() === name);
            const t = [];
            let t0 = 0;
            const f = (ts) => { t.push(ts - t0); if (ts - t0 < 2100) requestAnimationFrame(f); else done(t); };
            requestAnimationFrame(() => { t0 = performance.now(); button.click(); requestAnimationFrame(f); });
        }), chip);
        const start = r[1] ?? r[0];                                  // the second frame after the tap: the motion is under way
        const inMove = r.filter((x) => x > start && x <= start + 1500);
        const gaps = inMove.map((x, i) => x - (i === 0 ? start : inMove[i - 1])).sort((a, b) => a - b);
        const row = { run, to: chip, tapToMotionMs: Math.round(start), fps: +(inMove.length / 1.5).toFixed(1), medianMs: +gaps[Math.floor(gaps.length / 2)].toFixed(1), worstMs: +gaps[gaps.length - 1].toFixed(1) };
        rows.push(row);
        console.log(JSON.stringify(row));
        await page.waitForTimeout(500);
    }
    await ctx.close();
}
await browser.close();
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
for (const to of ['SYSTEM', 'FLOAT']) {
    const r = rows.filter((x) => x.to === to);
    console.log(`to ${to}: median fps ${med(r.map((x) => x.fps))} (min ${Math.min(...r.map((x) => x.fps))}), median frame ${med(r.map((x) => x.medianMs))} ms, tap to motion ${med(r.map((x) => x.tapToMotionMs))} ms`);
}
if (OUT) writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), base: BASE, throttle: RATE, rows }, null, 1));
