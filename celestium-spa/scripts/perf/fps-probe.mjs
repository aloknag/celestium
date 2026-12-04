// Frame-rate probe for the GPU landing: loads ?gl=1&perf=1 in Edge (playwright-core) at three viewports, three
// quality tiers and three CPU throttles, lets the scene settle, then reads the numbers the page keeps for itself
// (window.__celestium.perf(): rAF interval stats, CPU time per frame, GPU time per frame where the browser has a timer,
// which of the two the resolution controller reads as the limit, render scale, time to ready).
//
//   node scripts/perf/fps-probe.mjs [--base http://localhost:5199] [--path /cosmos] [--secs 8] [--tiers lite,standard,cinematic]
//        [--throttle 1,4,6] [--views 1280x800@1,1920x1080@2,390x844@2] [--out ../docs/perf/m0-probe.json] [--no-gpu-timer]
//        [--query '&frame=mysky'] [--hold ArrowRight] [--click SYSTEM]
//
// --no-gpu-timer hides EXT_disjoint_timer_query_webgl2 from the page (Safari and Firefox do not have it), so the
// resolution controller has to tell CPU from GPU by the page's own draw time alone.
//
// Read the numbers with two caveats (docs/perf/m0-results.md says it again): a headless Edge on a desktop GPU is
// not a phone, and CPU throttling slows JavaScript, not the GPU. The probe is a regression meter and a rough
// comparison between tiers; real-phone fps is for docs/perf/m0-phone-test.md.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const SECS = +arg('--secs', 8);
const TIERS = arg('--tiers', 'lite,standard,cinematic').split(',');
const THROTTLES = arg('--throttle', '1,4,6').split(',').map(Number);
const NO_TIMER = process.argv.includes('--no-gpu-timer');
const QUERY = arg('--query', '');                  // more URL switches, for another view
const PAGE = arg('--path', '/');                   // another page: /cosmos measures the Instrument
const HOLD = arg('--hold', null);                  // a key held while measuring (ArrowRight turns time: everything moves)
const CLICK = arg('--click', null);                // a frame chip tapped as measuring starts (with --secs 1.6: the move itself)
const VIEWS = arg('--views', '1280x800@1,1920x1080@2,390x844@2').split(',').map((v) => {
    const [size, dpr] = v.split('@');
    const [w, h] = size.split('x').map(Number);
    return { w, h, dpr: +dpr };
});
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, arg('--out', '../../../docs/perf/m0-probe.json'));
mkdirSync(path.dirname(OUT), { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const rows = [];
for (const v of VIEWS) {
    for (const tier of TIERS) {
        for (const rate of THROTTLES) {
            const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.dpr });
            if (NO_TIMER) await ctx.addInitScript(() => {
                const get = WebGL2RenderingContext.prototype.getExtension;
                WebGL2RenderingContext.prototype.getExtension = function (name) { return name === 'EXT_disjoint_timer_query_webgl2' ? null : get.call(this, name); };
            });
            const page = await ctx.newPage();
            const errors = [];
            const infos = [];
            page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'info' && m.text().includes('GPU renderer off')) infos.push(m.text()); });
            page.on('pageerror', (e) => errors.push(e.message));
            const cdp = await ctx.newCDPSession(page);
            await cdp.send('Emulation.setCPUThrottlingRate', { rate });
            const row = { view: `${v.w}x${v.h}@${v.dpr}x`, tier, throttle: rate };
            try {
                await page.goto(`${BASE}${PAGE}?gl=1&perf=1&q=${tier}&intro=0${QUERY}`, { waitUntil: 'load' });
                await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 90000 });
                await page.waitForTimeout(2500);                                          // dip, fade, texture fade-in, JIT warm-up
                if (HOLD) await page.keyboard.down(HOLD);
                await page.evaluate(() => window.__celestium.reset());
                if (CLICK) await page.locator('[data-sky="frames"] button', { hasText: CLICK }).dispatchEvent('click');   // the perf box covers the chips
                await page.waitForTimeout(SECS * 1000);
                const s = await page.evaluate(() => window.__celestium.perf());
                Object.assign(row, {
                    fps: +s.fps.toFixed(1), p50: +s.p50.toFixed(1), p95: +s.p95.toFixed(1), max: +s.max.toFixed(1),
                    cpuP50: +s.cpuP50.toFixed(2), cpuP95: +s.cpuP95.toFixed(2), gpuP50: s.gpuP50 == null ? null : +s.gpuP50.toFixed(2), bound: s.bound ?? null, scale: s.scale, render: `${s.renderW}x${s.renderH}`,
                    readyMs: s.readyMs === null ? null : Math.round(s.readyMs), fallback: s.fallback, n: s.n, renderer: s.renderer,
                });
            } catch (e) {
                row.error = String(e.message ?? e).split('\n')[0];
            }
            if (errors.length) row.consoleErrors = errors.slice(0, 3);
            if (infos.length) row.fellBack = infos[0];
            rows.push(row);
            console.log(JSON.stringify(row));
            await ctx.close();
        }
    }
}
await browser.close();

writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), secs: SECS, base: BASE, rows }, null, 1));
console.log('\nview            tier       cpu x   fps   p50    p95    max   cpu p50  gpu p50  bound  scale  render        ready ms');
for (const r of rows) {
    console.log(`${r.view.padEnd(15)} ${r.tier.padEnd(10)} ${String(r.throttle).padStart(4)}x ${String(r.fps ?? '-').padStart(6)} ${String(r.p50 ?? '-').padStart(6)} ${String(r.p95 ?? '-').padStart(6)} ${String(r.max ?? '-').padStart(6)} ${String(r.cpuP50 ?? '-').padStart(8)} ${String(r.gpuP50 ?? '-').padStart(8)} ${String(r.bound ?? '-').padStart(6)} ${String(r.scale ?? '-').padStart(6)}  ${String(r.render ?? '-').padEnd(12)} ${r.readyMs ?? '-'}${r.error ? '  ERROR ' + r.error : ''}${r.fallback ? '  FALLBACK' : ''}`);
}
console.log('\nsaved', OUT);
