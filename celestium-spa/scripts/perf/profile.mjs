// Where the main thread's JavaScript goes on the GPU landing: a V8 CPU profile (Chrome's Profiler domain) taken while
// the scene runs, summed by function and by file, per frame. Meant for the phone-sized case under CPU throttle.
//
//   node scripts/perf/profile.mjs [--base http://localhost:5199] [--view 390x844@2] [--tier standard] [--throttle 4]
//        [--secs 8] [--top 25] [--query "tour=0"] [--json out.json] [--hold ArrowRight]
//
// Serve a production build that is not minified, or the function names are single letters:
//   npx vite build --minify false --outDir /some/dir --emptyOutDir && npx vite preview --outDir /some/dir --port 5196
// Times are wall-clock under the throttle (a 4x throttle inflates them 4x); read the shares, and ms per frame as
// "what a phone-class CPU pays". "(program)" is the browser's own work (style, layout, compositing, GL command
// submission inside ANGLE); "(garbage collector)" is GC; "(idle)" is the thread waiting for the next frame.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const [size, dprText] = arg('--view', '390x844@2').split('@');
const [W, H] = size.split('x').map(Number);
const TIER = arg('--tier', 'standard');
const RATE = +arg('--throttle', 4);
const SECS = +arg('--secs', 8);
const TOP = +arg('--top', 25);
const QUERY = arg('--query', 'tour=0');
const JSON_OUT = arg('--json', null);
const HOLD = arg('--hold', null);                  // a key held while profiling

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +dprText });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
await page.goto(`${BASE}/?gl=1&perf=1&q=${TIER}&intro=0&${QUERY}`, { waitUntil: 'load' });
await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 90000 });
await page.waitForTimeout(3000);                                                // dip, fade-ins, JIT warm-up
if (HOLD) await page.keyboard.down(HOLD);
await page.evaluate(() => window.__celestium.reset());
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });             // microseconds
await cdp.send('Profiler.start');
await page.waitForTimeout(SECS * 1000);
const { profile } = await cdp.send('Profiler.stop');
const perf = await page.evaluate(() => window.__celestium.perf());
await browser.close();

const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const self = new Map();                                                         // node id -> self microseconds
let total = 0;
profile.samples.forEach((id, i) => {
    const dt = profile.timeDeltas[i] ?? 0;
    self.set(id, (self.get(id) ?? 0) + dt);
    total += dt;
});
const shortUrl = (u) => (u ? u.replace(/^.*\/assets\//, '').replace(/^.*\/node_modules\//, 'node_modules/') : '');
const rows = new Map();
for (const [id, us] of self) {
    const f = byId.get(id).callFrame;
    const key = `${f.functionName || '(anonymous)'}  ${shortUrl(f.url)}${f.url ? `:${f.lineNumber + 1}` : ''}`;
    rows.set(key, (rows.get(key) ?? 0) + us);
}
const frames = Math.max(1, perf.frames);
const ms = (us) => (us / 1000 / frames);
const sorted = [...rows].sort((a, b) => b[1] - a[1]);
const idle = rows.get('(idle)  ') ?? 0;
console.log(`${W}x${H}@${dprText}x  ${TIER}  ${RATE}x throttle  ${SECS} s  ${frames} frames  fps ${perf.fps.toFixed(1)}  p50 ${perf.p50.toFixed(1)} ms  draw() cpu p50 ${perf.cpuP50.toFixed(2)} ms  scale ${perf.scale}`);
console.log(`busy ${((total - idle) / 1000 / frames).toFixed(2)} ms per frame of ${(total / 1000 / frames).toFixed(2)} (${(((total - idle) / total) * 100).toFixed(0)}% of the thread)\n`);
console.log('ms/frame   share   self time by function');
for (const [key, us] of sorted.slice(0, TOP)) console.log(`${ms(us).toFixed(2).padStart(8)} ${(((us / total) * 100).toFixed(1) + '%').padStart(7)}   ${key}`);

const files = new Map();
for (const [id, us] of self) {
    const f = byId.get(id).callFrame;
    const k = f.url ? shortUrl(f.url) : f.functionName || '(native)';
    files.set(k, (files.get(k) ?? 0) + us);
}
console.log('\nms/frame   share   self time by file');
for (const [k, us] of [...files].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`${ms(us).toFixed(2).padStart(8)} ${(((us / total) * 100).toFixed(1) + '%').padStart(7)}   ${k}`);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ view: arg('--view', '390x844@2'), tier: TIER, throttle: RATE, secs: SECS, frames, perf, top: sorted.slice(0, 60).map(([k, us]) => ({ k, msPerFrame: +ms(us).toFixed(3) })) }, null, 1));
