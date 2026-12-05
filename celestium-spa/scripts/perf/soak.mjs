// The wallpaper runs for days: this watches ?wallpaper=1&every=10 go round for a while and checks that nothing grows.
// Once a round, on Float, after a forced garbage collection: the JS heap, DOM nodes and event listeners (DevTools
// protocol), the live WebGL objects (create/delete counted in the page) and contexts, the history length, the frame rate,
// render scale and watchdog (?perf=1), and every console error. The first round loads the Instrument's chunk and samples
// System's orbits, so rounds are compared from the second on.
//
//   node scripts/perf/soak.mjs [--base http://localhost:5199] [--minutes 12] [--size 1280x800]
// Exit 1 if anything grew or failed.
import { chromium } from 'playwright-core';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const MINUTES = +arg('--minutes', 12);
const [W, H] = arg('--size', '1280x800').split('x').map(Number);

const COUNT_GL = () => {
    const live = (window.__glLive = {});
    const proto = WebGL2RenderingContext.prototype;
    for (const kind of ['Texture', 'Buffer', 'Program', 'Shader', 'VertexArray', 'Framebuffer', 'Renderbuffer', 'Query', 'Sampler']) {
        const create = proto[`create${kind}`], remove = proto[`delete${kind}`];
        proto[`create${kind}`] = function (...a) { const o = create.apply(this, a); if (o) live[kind] = (live[kind] ?? 0) + 1; return o; };
        proto[`delete${kind}`] = function (o) { if (o) live[kind] = (live[kind] ?? 0) - 1; return remove.call(this, o); };
    }
    const contexts = new Set(), get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const ctx = get.call(this, type, ...rest);
        if (ctx && type === 'webgl2') { contexts.add(ctx); window.__glContexts = contexts.size; }
        return ctx;
    };
};

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(COUNT_GL);
const cdp = await ctx.newCDPSession(page);
await page.goto(`${BASE}/?wallpaper=1&every=10&perf=1`, { waitUntil: 'load' });
await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });

// the view on screen; geometry still published from under the Instrument (just left) is not a view of its own
const view = () => page.evaluate(() => {
    if (location.pathname === '/cosmos') return 'instrument';
    const b = JSON.parse(document.querySelector('canvas[data-sky="gl"]')?.getAttribute('data-gl-bodies') ?? '{}');
    return b.stage?.on ? 'loading' : b.frame ?? 'loading';
});
const seen = new Map();
const rounds = [];
const end = Date.now() + MINUTES * 60_000;
let was = '';
while (Date.now() < end) {
    const v = await view();
    if (v !== was && v !== 'loading') {
        was = v;
        seen.set(v, (seen.get(v) ?? 0) + 1);
        if (v === 'float') {
            await page.waitForTimeout(4000);                       // the move there is over
            await cdp.send('HeapProfiler.collectGarbage');
            const heap = (await cdp.send('Runtime.getHeapUsage')).usedSize;
            const dom = await cdp.send('Memory.getDOMCounters');
            const here = await page.evaluate(() => ({ gl: { ...window.__glLive }, contexts: window.__glContexts, history: history.length, perf: window.__celestium?.perf?.() }));
            const r = { at: Math.round((Date.now() - (end - MINUTES * 60_000)) / 1000), heapMB: +(heap / 1048576).toFixed(2), nodes: dom.nodes, listeners: dom.jsEventListeners,
                gl: here.gl, contexts: here.contexts, history: here.history, fps: +(here.perf?.fps ?? 0).toFixed(1), scale: here.perf?.scale, fallback: here.perf?.fallback, frames: here.perf?.frames };
            rounds.push(r);
            console.log(`${String(r.at).padStart(4)} s  heap ${r.heapMB} MB  nodes ${r.nodes}  listeners ${r.listeners}  gl ${Object.entries(r.gl).map(([k, n]) => `${k[0]}${k.slice(1, 4)}:${n}`).join(' ')}  ctx ${r.contexts}  history ${r.history}  ${r.fps} fps  scale ${r.scale}  fallback ${r.fallback}`);
        }
    }
    await page.waitForTimeout(500);
}
const switches = [...seen.values()].reduce((a, b) => a + b, 0) - 1;
console.log(`\n${switches} switches in ${MINUTES} min; views: ${[...seen].map(([k, n]) => `${k} ${n}`).join(', ')}`);

const later = rounds.slice(1);                                  // from the second round
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const first = later.slice(0, 3), last = later.slice(-3);
const m = (rs, k) => median(rs.map((r) => r[k]));
const glKey = (r) => JSON.stringify(Object.entries(r.gl).sort());
const checks = [
    ['enough rounds to judge', later.length >= 4, `${rounds.length}`],
    ['every view shown', ['float', 'stand', 'dial', 'mysky', 'system', 'instrument'].every((k) => seen.has(k)), ''],
    ['JS heap does not climb (last rounds within 5 % + 1 MB of the first)', m(last, 'heapMB') <= m(first, 'heapMB') * 1.05 + 1, `${m(first, 'heapMB')} -> ${m(last, 'heapMB')} MB`],
    ['DOM nodes do not climb', m(last, 'nodes') <= m(first, 'nodes') + 10, `${m(first, 'nodes')} -> ${m(last, 'nodes')}`],
    ['event listeners do not climb', m(last, 'listeners') <= m(first, 'listeners') + 2, `${m(first, 'listeners')} -> ${m(last, 'listeners')}`],
    ['live GPU objects stay the same', new Set(later.map(glKey)).size === 1, [...new Set(later.map(glKey))].join(' vs ').slice(0, 300)],
    ['one WebGL context', later.every((r) => r.contexts === 1), ''],
    ['history does not grow', later.every((r) => r.history <= 3), `${later.at(-1)?.history}`],
    ['30 fps at full scale, the watchdog quiet', later.every((r) => r.fps > 27 && r.fps < 31 && r.scale === 1 && r.fallback === false), `${m(later, 'fps')} fps, scale ${m(later, 'scale')}`],
    ['no console errors', errors.length === 0, errors.slice(0, 3).join(' | ')],
];
for (const [name, ok, detail] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
await browser.close();
process.exit(checks.every((c) => c[1]) ? 0 : 1);
