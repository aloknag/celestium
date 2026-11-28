// Evidence sheets for M0: frames recorded from the page's own compositor (CDP screencast, so the timing is the
// page's and not the screenshot call's, which takes half a second here), laid out as contact sheets.
//   node scripts/capture/sheets.mjs [--base http://localhost:5199] [--out ../docs/capture/sheets]
// Writes: scrub-8frames.png (drag the Earth, 8 frames), orbit-dial-to-stand.png (the tilt and azimuth swing),
//         intro-8frames.png (the ignition), float-vs-stand-24h.png (24 hourly frames each), and prints the
//         pin-to-Sun separation and the per-pixel motion energy of Float and Stand over 24 h.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), arg('--out', '../../../docs/capture/sheets'));
mkdirSync(OUT, { recursive: true });
const ONLY = arg('--only', null);                                  // scrub,orbit,intro,day (default: all)
const want = (k) => !ONLY || ONLY.split(',').includes(k);
const W = 1280, H = 800;

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(query, { dpr = 1, w = W, h = H } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?gl=1&${query}`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    return { ctx, page };
}

// Record the compositor's frames for ms milliseconds while act() runs. Returns [{ t (ms since act began), buf }].
async function record(page, ms, act) {
    const cdp = await page.context().newCDPSession(page);
    const frames = [];
    let t0 = 0;
    cdp.on('Page.screencastFrame', async (f) => {
        frames.push({ t: t0 === 0 ? 0 : Date.now() - t0, buf: Buffer.from(f.data, 'base64') });
        await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, everyNthFrame: 1 });
    await page.waitForTimeout(150);
    t0 = Date.now();
    await act();
    await page.waitForTimeout(ms);
    await cdp.send('Page.stopScreencast');
    await cdp.detach();
    return frames;
}

// the frame nearest to each wanted time
const pick = (frames, times) => times.map((t) => frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)));

async function sheet(name, items, cols, thumbW = 420) {
    const thumbH = Math.round((thumbW * H) / W);
    const rows = Math.ceil(items.length / cols);
    const cells = await Promise.all(items.map(async (it, i) => {
        const img = await sharp(it.buf).resize(thumbW, thumbH).png().toBuffer();
        const label = Buffer.from(`<svg width="${thumbW}" height="26"><text x="8" y="19" font-family="monospace" font-size="15" fill="#ffd9a0">${it.label}</text></svg>`);
        const cell = await sharp({ create: { width: thumbW, height: thumbH, channels: 3, background: '#000' } })
            .composite([{ input: img }, { input: label, top: thumbH - 26, left: 0 }]).png().toBuffer();
        return { input: cell, left: (i % cols) * (thumbW + 4), top: Math.floor(i / cols) * (thumbH + 4) };
    }));
    const file = path.join(OUT, name);
    await sharp({ create: { width: cols * (thumbW + 4), height: rows * (thumbH + 4), channels: 3, background: '#111' } }).composite(cells).png().toFile(file);
    console.log('saved', file);
}

// ---- scrub: 8 frames while the Earth is dragged to the right, then the snap back -------------------------------
if (want('scrub')) {
    const { ctx, page } = await open('intro=0');
    await page.waitForTimeout(1800);
    const b = JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
    const frames = await record(page, 3300, async () => {
        await page.mouse.move(b.earth.x, b.earth.y);
        await page.mouse.down();
        await page.mouse.move(b.earth.x + 260, b.earth.y, { steps: 40 });   // about 1 s of dragging
        await page.mouse.up();
    });
    const times = [0, 250, 500, 750, 1100, 1500, 2000, 2800];
    const chosen = pick(frames, times);
    await sheet('scrub-8frames.png', chosen.map((f, i) => ({ buf: f.buf, label: `t=${times[i]} ms ${i < 4 ? 'dragging' : 'released'}` })), 4);
    console.log(`scrub: ${frames.length} compositor frames over 3.3 s`);
    await ctx.close();
}

// ---- Dial to Stand: the tilt and the azimuth swing ------------------------------------------------------------------
if (want('orbit')) {
    const { ctx, page } = await open('intro=0&t=2026-11-27T16:30:00Z&cap=1&frame=dial');
    await page.waitForTimeout(1800);
    const frames = await record(page, 1700, () => page.locator('[data-sky="frames"] button', { hasText: 'STAND' }).click());
    const times = [0, 160, 320, 480, 640, 800, 1000, 1400];
    await sheet('orbit-dial-to-stand.png', pick(frames, times).map((f, i) => ({ buf: f.buf, label: `t=${times[i]} ms` })), 4);
    console.log(`orbit: ${frames.length} compositor frames`);
    await ctx.close();
}

// ---- the ignition ---------------------------------------------------------------------------------------------------------
if (want('intro')) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?gl=1&intro=1`, { waitUntil: 'load' });
    const frames = await record(page, 6500, () => page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 }).then(() => {}));
    const times = [200, 900, 1500, 2100, 2700, 3300, 3900, 5200];
    await sheet('intro-8frames.png', pick(frames, times).map((f, i) => ({ buf: f.buf, label: `t=${times[i]} ms after load` })), 4);
    console.log(`intro: ${frames.length} compositor frames`);
    await ctx.close();
}

// ---- Float versus Stand over 24 hours: contact sheets, pin-to-Sun separation, motion energy -------------------------
// Frozen model time (?t=) per hour so the two frames differ only in the camera. Motion energy is the mean absolute
// difference between consecutive hourly frames, per pixel: how much of the picture the hour-to-hour change moves.
async function day(frame) {
    const shots = [], pins = [];
    for (let h = 0; h < 24; h += 1) {
        const iso = `2026-11-27T${String(h).padStart(2, '0')}:00:00Z`;
        const o = await open(`intro=0&cap=1&frame=${frame}&t=${iso}`);
        await o.page.waitForTimeout(1800);
        const b = JSON.parse(await o.page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
        shots.push({ buf: await o.page.screenshot({ type: 'jpeg', quality: 85 }), label: `${frame} ${String(h).padStart(2, '0')}:00 UTC` });
        pins.push({ h, sun: b.sun, pin: b.pin, earth: b.earth });
        await o.ctx.close();
    }
    return { shots, pins };
}
const results = {};
for (const frame of want('day') ? ['float', 'stand'] : []) {
    const { shots, pins } = await day(frame);
    await sheet(`${frame}-24h.png`, shots, 6, 300);
    let energy = 0;
    for (let i = 1; i < shots.length; i++) {
        const a = await sharp(shots[i - 1].buf).resize(320, 200).greyscale().raw().toBuffer();
        const c = await sharp(shots[i].buf).resize(320, 200).greyscale().raw().toBuffer();
        let s = 0; for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - c[k]);
        energy += s / a.length;
    }
    // On screen, the angle from the pin to the Sun around the Earth's centre is the picture of "how far into the day":
    // it needs the pin to be on the visible hemisphere. Report how many hours that holds, and how far apart they are.
    const seen = pins.filter((p) => p.pin.v);
    const sep = seen.map((p) => Math.hypot(p.pin.x - p.sun.x, p.pin.y - p.sun.y));
    const bearing = seen.map((p) => {
        const a = Math.atan2(p.pin.y - p.earth.y, p.pin.x - p.earth.x), b = Math.atan2(p.sun.y - p.earth.y, p.sun.x - p.earth.x);
        return Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 180 / Math.PI;
    });
    results[frame] = {
        motionEnergy: +(energy / (shots.length - 1)).toFixed(3),
        earthRadiusPx: { min: Math.min(...pins.map((p) => p.earth.r)), max: Math.max(...pins.map((p) => p.earth.r)) },   // constant: the Earth keeps one size
        hoursPinVisible: seen.length,
        pinToSunPx: seen.length ? { min: Math.round(Math.min(...sep)), median: Math.round([...sep].sort((a, b) => a - b)[Math.floor(sep.length / 2)]), max: Math.round(Math.max(...sep)) } : null,
        bearingDeg: seen.length ? { min: Math.round(Math.min(...bearing)), max: Math.round(Math.max(...bearing)) } : null,
        sunTrack: pins.map((p) => [Math.round(p.sun.x), Math.round(p.sun.y)]),
    };
    console.log(frame, JSON.stringify({ ...results[frame], sunTrack: undefined }));
}
if (want('day')) writeFileSync(path.join(OUT, 'float-vs-stand.json'), JSON.stringify(results, null, 1));
await browser.close();
