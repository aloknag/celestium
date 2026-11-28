// How long the GPU landing takes to ignite: from navigation to the moment the scene is drawable (data-gl-ready), to the
// start of the ignition (the GPU canvas becomes visible, after the 400 ms dip), and to the title card fading out. Watched
// from outside with observers injected into the page, so the same script times any build (before and after a change).
//
//   node scripts/perf/ignition-timing.mjs [--base http://localhost:5199] [--runs 5] [--views 1280x800@1,390x844@2]
//        [--nets none,fast4g]
//
// "none" is the local server as it is. "fast4g" is 9 Mbit/s down, 1.5 Mbit/s up and a 170 ms round trip (WebPageTest's
// 4G profile), with the cache off. A visit is forced to play the ignition (?intro=1), so the numbers are those of a
// first visit. Times are milliseconds in the page's own clock, which starts at navigation. The median of the runs is
// printed, with the spread.
import { chromium } from 'playwright-core';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const RUNS = +arg('--runs', 5);
const VIEWS = arg('--views', '1280x800@1,390x844@2').split(',').map((v) => { const [s, d] = v.split('@'); const [w, h] = s.split('x').map(Number); return { w, h, dpr: +d }; });
const NETS = arg('--nets', 'none,fast4g').split(',');
const FAST_4G = { offline: false, latency: 170, downloadThroughput: (9 * 1e6) / 8, uploadThroughput: (1.5 * 1e6) / 8 };

const OBSERVE = () => {
    const ign = (window.__ign = {});
    const now = () => Math.round(performance.now());
    new MutationObserver(() => {
        const c = document.querySelector('canvas[data-sky="gl"]');
        if (!c) return;
        if (c.dataset.glReady === '1' && ign.ready === undefined) ign.ready = now();
        if (c.style.opacity === '1' && ign.start === undefined) ign.start = now();
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-gl-ready', 'style'] });
    const tick = () => {
        const t = [...document.querySelectorAll('[data-gl="labels"] div')].find((d) => d.textContent?.startsWith('We do not watch'));
        const o = t ? Number(t.style.opacity || 0) : 0;
        if (o > 0.5 && ign.titleUp === undefined) ign.titleUp = now();
        if (ign.titleUp !== undefined && o < 0.02 && ign.titleGone === undefined) ign.titleGone = now();
        if (ign.titleGone === undefined) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
};

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const out = [];
for (const v of VIEWS) {
    for (const net of NETS) {
        const runs = [];
        for (let i = 0; i < RUNS; i++) {
            const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.dpr });
            const page = await ctx.newPage();
            const cdp = await ctx.newCDPSession(page);
            await cdp.send('Network.enable');
            await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
            if (net === 'fast4g') await cdp.send('Network.emulateNetworkConditions', FAST_4G);
            await page.addInitScript(OBSERVE);
            await page.goto(`${BASE}/?gl=1&intro=1&tour=0`, { waitUntil: 'commit' });
            await page.waitForFunction(() => window.__ign?.titleGone !== undefined, null, { timeout: 120000 });
            runs.push(await page.evaluate(() => window.__ign));
            await ctx.close();
        }
        const col = (k) => runs.map((r) => r[k]);
        const row = { view: `${v.w}x${v.h}@${v.dpr}x`, net, ready: median(col('ready')), start: median(col('start')), titleGone: median(col('titleGone')), startRange: [Math.min(...col('start')), Math.max(...col('start'))] };
        out.push(row);
        console.log(JSON.stringify(row));
    }
}
await browser.close();
console.log('\nview           network   scene drawable   ignition starts   title gone     (ms from navigation, median of ' + RUNS + ')');
for (const r of out) console.log(`${r.view.padEnd(14)} ${r.net.padEnd(9)} ${String(r.ready).padStart(14)} ${String(r.start).padStart(17)} ${String(r.titleGone).padStart(12)}     start ${r.startRange[0]}..${r.startRange[1]}`);
