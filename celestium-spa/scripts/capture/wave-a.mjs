// Stills for Wave A: the Menu (settings and keys, then credits) on desktop and phone, the Moon label's phase glyph at the
// eight principal phases, a frame sequence of the auto tour moving Float, Stand and Dial, and the phone title card.
//   node scripts/capture/wave-a.mjs [--base http://localhost:5199] [--out ../docs/capture/wave-a] [--only menu,moon,tour,title]
// Output (gitignored): menu-*.png, moon-phases.png, tour-frames.png, title-*.png.
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import * as Astronomy from 'astronomy-engine';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const ONLY = arg('--only', null);
const want = (k) => !ONLY || ONLY.split(',').includes(k);
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), arg('--out', '../../../docs/capture/wave-a'));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(query, w, h, dpr) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?gl=1&${query}`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    return { ctx, page, errors };
}
const bodies = async (page) => JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));

async function sheet(name, items, cols, thumbW, thumbH) {
    const cells = await Promise.all(items.map(async (it, i) => {
        const img = await sharp(it.buf).resize(thumbW, thumbH, { fit: 'contain', background: '#05070f' }).png().toBuffer();
        const label = Buffer.from(`<svg width="${thumbW}" height="22"><text x="6" y="16" font-family="monospace" font-size="13" fill="#ffd9a0">${it.label}</text></svg>`);
        const cell = await sharp({ create: { width: thumbW, height: thumbH, channels: 3, background: '#05070f' } }).composite([{ input: img }, { input: label, top: thumbH - 22, left: 0 }]).png().toBuffer();
        return { input: cell, left: (i % cols) * (thumbW + 4), top: Math.floor(i / cols) * (thumbH + 4) };
    }));
    const rows = Math.ceil(items.length / cols);
    await sharp({ create: { width: cols * (thumbW + 4), height: rows * (thumbH + 4), channels: 3, background: '#111' } }).composite(cells).png().toFile(path.join(OUT, name));
    console.log('saved', path.join(OUT, name));
}

// ---- the Menu: settings and keys, then credits (scrolled to the end) ------------------------------------------------
if (want('menu')) {
    for (const [w, h, dpr] of [[1280, 800, 2], [390, 844, 2], [320, 568, 2]]) {
        const { ctx, page, errors } = await open('intro=0&cap=1&tour=0&t=2026-11-27T16:30:00Z', w, h, dpr);
        await page.waitForTimeout(1500);
        await page.locator('[data-sky="menu-button"]').click();
        await page.locator('#sky-menu').getByText('Credits', { exact: true }).waitFor();
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(OUT, `menu-settings-${w}x${h}.png`) });
        await page.locator('#sky-menu').evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `menu-credits-${w}x${h}.png`) });
        console.log(`menu ${w}x${h}`, errors.length ? `(console errors: ${errors.join(' | ')})` : '');
        await ctx.close();
    }
}

// ---- the Moon label's glyph at the eight principal phases (Dial view: the Moon is never behind the Earth) ----------------
if (want('moon')) {
    const items = [];
    let from = new Date(Date.UTC(2026, 11, 1));
    for (const elong of [0, 45, 90, 135, 180, 225, 270, 315]) {
        const t = Astronomy.SearchMoonPhase(elong, from, 40).date;
        from = new Date(t.getTime() - 3 * 86400e3);
        const { ctx, page } = await open(`intro=0&cap=1&tour=0&frame=dial&t=${t.toISOString()}`, 1280, 800, 3);
        await page.waitForTimeout(1600);
        const b = await bodies(page);
        const l = b.labels.find((x) => x.n === 'MOON');
        const word = ((await page.locator('[data-sky="sentence"]').textContent()) ?? '').match(/·\s*([a-z-]+(?: [a-z]+)?) Moon in/)?.[1] ?? '?';
        const pad = 10;
        const clip = { x: Math.max(0, l.x - l.w / 2 - pad), y: Math.max(0, l.y - l.h / 2 - pad), width: l.w + 2 * pad, height: l.h + 2 * pad };
        const crop = await page.screenshot({ clip });
        items.push({ buf: await sharp(crop).resize({ width: 330, kernel: 'nearest' }).png().toBuffer(), label: `${elong} deg: ${word}${l.v ? '' : ' (label hidden)'}` });
        await ctx.close();
    }
    await sheet('moon-phases.png', items, 4, 330, 150);
}

// ---- the auto tour: Float, Stand, Dial (frames from the compositor, so the timing is the page's) -------------------------
if (want('tour')) {
    const { ctx, page } = await open('intro=0&cap=1&tour=1&tourMs=1500,3500&t=2026-11-27T16:30:00Z', 1280, 800, 1);
    const cdp = await ctx.newCDPSession(page);
    const frames = [];
    let t0 = Date.now();
    cdp.on('Page.screencastFrame', async (f) => { frames.push({ t: Date.now() - t0, buf: Buffer.from(f.data, 'base64') }); await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 2 });
    t0 = Date.now();
    const pressed = async () => (await page.locator('[data-sky="frames"] button[aria-pressed="true"]').textContent().catch(() => ''))?.trim();
    const log = [];
    let last = '';
    while (Date.now() - t0 < 17000) { const f = await pressed(); if (f !== last) { log.push({ t: Date.now() - t0, f }); last = f; } await page.waitForTimeout(80); }
    await cdp.send('Page.stopScreencast');
    const at = (t) => frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    const moves = log.slice(1).map((m) => m.t);                      // when the tour asked for STAND, DIAL, FLOAT, STAND...
    const picks = [];
    picks.push([Math.max(200, moves[0] - 600), `${log[0].f}: nobody has touched it`]);
    for (let i = 0; i < 4 && log[i + 1]; i++) { picks.push([moves[i] + 450, `moving to ${log[i + 1].f}`]); picks.push([moves[i] + 1800, `${log[i + 1].f}`]); }
    picks.splice(8);
    await sheet('tour-frames.png', picks.map(([t, label]) => ({ buf: at(t).buf, label: `${(t / 1000).toFixed(1)} s  ${label}` })), 4, 420, 262);
    console.log('tour log', JSON.stringify(log));
    await ctx.close();
}

// ---- the title card on phones (the ignition's first words), at three widths --------------------------------------------------
if (want('title')) {
    for (const [w, h] of [[320, 568], [390, 844], [430, 932]]) {
        const { ctx, page } = await open('intro=1&tour=0', w, h, 2);
        const sel = '[data-gl="labels"] div';
        const t0 = Date.now();
        let shot = false;
        while (Date.now() - t0 < 6000 && !shot) {
            const o = await page.evaluate(() => Number([...document.querySelectorAll('[data-gl="labels"] div')].find((d) => d.textContent?.startsWith('We do not watch'))?.style.opacity ?? 0));
            if (o > 0.97) { await page.screenshot({ path: path.join(OUT, `title-${w}x${h}.png`) }); shot = true; }
            await page.waitForTimeout(40);
        }
        void sel;
        console.log(`title ${w}x${h}`, shot ? 'captured' : 'NOT CAPTURED');
        await ctx.close();
    }
}
await browser.close();
