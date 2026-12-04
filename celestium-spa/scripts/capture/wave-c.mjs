// Stills for Wave C (My Sky): a summer night with the Milky Way, a winter night with planets, a twilight, a day with the Sun,
// the Moon and planets, a young Moon close up, a southern-hemisphere pin, phones, the Menu, and the move there as a strip.
//   node scripts/capture/wave-c.mjs [--base http://localhost:5199] [--out ../docs/capture/wave-c] [--only night,twilight,day,moon,south,phone,menu,strip]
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
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), arg('--out', '../../../docs/capture/wave-c'));
mkdirSync(OUT, { recursive: true });

const SUMMER = '2027-08-05T21:30:00Z';      // the galactic centre over the southern horizon
const PLANETS = '2027-02-15T23:00:00Z';     // Mars and Jupiter high in the south-east, the winter Milky Way
const TWILIGHT = '2027-01-06T16:30:00Z';    // the Sun 4 degrees down, Saturn up
const DAY = '2027-01-06T11:00:00Z';         // the Sun, a thin Moon, Venus and Mercury
const MOON = '2027-01-11T17:30:00Z';        // a young Moon in the evening
const SYDNEY = '&lat=-33.87&lon=151.21';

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
async function still(name, query, w, h, dpr, clip) {
    const { ctx, page } = await open(query, w, h, dpr);
    await page.screenshot({ path: path.join(OUT, `${name}.png`), ...(clip ? { clip: clip(await bodies(page)) } : {}) });
    await ctx.close();
}

if (want('night')) {
    await still('night-summer', `frame=mysky&t=${SUMMER}`);
    await still('night-planets', `frame=mysky&t=${PLANETS}`);
}
if (want('twilight')) await still('twilight', `frame=mysky&t=${TWILIGHT}`);
if (want('day')) await still('day', `frame=mysky&t=${DAY}`);
if (want('moon')) await still('moon-crop', `frame=mysky&t=${MOON}`, 1280, 800, 2, (b) => ({ x: b.moon.x - 100, y: b.moon.y - 80, width: 200, height: 160 }));
if (want('south')) await still('south-sydney', `frame=mysky&t=2027-01-15T11:00:00Z${SYDNEY}`);   // 22:00 there
if (want('phone')) {
    await still('phone-night', `frame=mysky&t=${SUMMER}`, 390, 844, 2);
    await still('phone-day', `frame=mysky&t=${DAY}`, 390, 844, 2);
    await still('phone-short', `frame=mysky&t=${TWILIGHT}`, 844, 390, 2);
}
if (want('menu')) {
    const { ctx, page } = await open(`frame=mysky&t=${TWILIGHT}`);
    await page.locator('[data-sky="menu-button"]').click();
    await page.waitForTimeout(1300);
    await page.screenshot({ path: path.join(OUT, 'menu.png') });
    await ctx.close();
}
if (want('strip')) {                                              // Float to My Sky: the browser's screencast, a frame every ~150 ms
    const { ctx, page } = await open(`t=${TWILIGHT}`);
    const cdp = await ctx.newCDPSession(page);
    const shots = [];
    cdp.on('Page.screencastFrame', (f) => {
        shots.push({ at: f.metadata.timestamp * 1000, buf: Buffer.from(f.data, 'base64') });
        cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 640, maxHeight: 400, everyNthFrame: 1 });
    await page.waitForTimeout(400);
    const t0 = Date.now();
    await page.locator('[data-sky="frames"] button', { hasText: 'MY SKY' }).click();
    await page.waitForTimeout(1600);
    await cdp.send('Page.stopScreencast');
    const wanted = [-50, 180, 350, 480, 600, 750, 900, 1400];
    const pick = wanted.map((ms) => shots.reduce((best, s) => (Math.abs(s.at - t0 - ms) < Math.abs(best.at - t0 - ms) ? s : best)));
    const W = 320, H = 200;
    const cells = await Promise.all(pick.map(async (s, i) => ({ input: await sharp(s.buf).resize(W, H).png().toBuffer(), left: (i % 4) * (W + 4), top: Math.floor(i / 4) * (H + 4) })));
    await sharp({ create: { width: 4 * W + 12, height: 2 * H + 4, channels: 3, background: '#2a3050' } }).composite(cells).png().toFile(path.join(OUT, 'strip-float-to-mysky.png'));
    console.log(`strip: ${shots.length} frames, picked at ${pick.map((s) => Math.round(s.at - t0)).join(' ')} ms from the tap`);
    await ctx.close();
}

await browser.close();
console.log(`stills in ${OUT}; console errors: ${errors.length ? errors.slice(0, 5).join(' | ') : 'none'}`);
