// Fallback proof: with ?gl=1 but no usable WebGL2, and after the GPU context is lost twice, the page must end
// up on the Canvas 2D landing it started with: nothing blank, no GPU canvas, no frame chips, no console errors.
// The same two failures on the Instrument (/cosmos?gl=1) must leave the flat dial, with no 2D sky behind it.
//   node scripts/capture/fallback.mjs [--base http://localhost:5199] [--out ../docs/capture/fallback]
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), arg('--out', '../../../docs/capture/fallback'));
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const browser = await chromium.launch({ channel: 'msedge', headless: true });

// How much is on the 2D canvas: the share of pixels that are not near-black (a blank sky would be about zero).
async function litShare(png) {
    const { data, info } = await sharp(png).resize(160, 100).raw().toBuffer({ resolveWithObject: true });
    let lit = 0;
    for (let i = 0; i < data.length; i += info.channels) if (Math.max(data[i], data[i + 1], data[i + 2]) > 40) lit++;
    return lit / (info.width * info.height);
}

const NO_WEBGL = () => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') return null;
        return real.call(this, type, ...rest);
    };
};
async function loseTwice(page) {
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    await page.waitForTimeout(1200);
    for (let i = 0; i < 2; i++) {
        await page.evaluate(() => {
            const gl = document.querySelector('canvas[data-sky="gl"]').getContext('webgl2');
            const ext = gl.getExtension('WEBGL_lose_context');
            window.__lose = ext;
            ext.loseContext();
        });
        await page.waitForTimeout(500);
        await page.evaluate(() => window.__lose.restoreContext());
        await page.waitForTimeout(1500);
    }
}

async function instrument(name, { initScript, after }) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    if (initScript) await page.addInitScript(initScript);
    await page.goto(`${BASE}/cosmos?gl=1`, { waitUntil: 'load' });
    await after(page);
    await page.waitForTimeout(1500);
    const state = await page.evaluate(() => {
        const gl = document.querySelector('canvas[data-sky="gl"]');
        const two = document.querySelector('canvas[role="img"]:not([data-sky="gl"])');
        const dial = document.querySelector('[data-dial]');
        return {
            up: document.querySelector('[data-instrument]')?.dataset.skyUp,
            glHidden: !gl || getComputedStyle(gl).display === 'none' || Number(getComputedStyle(gl).opacity) === 0,
            twoHidden: !two || getComputedStyle(two).visibility === 'hidden',
            dial: !!dial && getComputedStyle(dial).visibility === 'visible',
            line: [...document.querySelectorAll('[data-symbol]')].map((b) => b.dataset.value).join(' '),
        };
    });
    const png = await page.screenshot({ path: path.join(OUT, `instrument-${name}.png`) });
    const lit = await litShare(png);
    check(`instrument ${name}: the flat dial is the picture`, state.up === '0' && state.glHidden && state.dial, JSON.stringify(state));
    check(`instrument ${name}: no 2D sky behind it`, state.twoHidden);
    check(`instrument ${name}: the numbers are there and the page is not blank`, /^175k 358° (\d{3}|NULL) \d\d [\d.]+°$/.test(state.line) && lit > 0.01, `${state.line}, lit ${(lit * 100).toFixed(1)} %`);
    await page.click('[data-sky="menu-button"]');
    const credits = await page.locator('#sky-menu', { hasText: 'Credits' }).count();
    await page.locator('#sky-menu a', { hasText: 'Sky' }).click();
    await page.waitForTimeout(800);
    const back = await page.evaluate(() => {
        const two = document.querySelector('canvas[role="img"]:not([data-sky="gl"])');
        return !!two && getComputedStyle(two).visibility === 'visible' && !document.querySelector('[data-sky="frames"]');
    });
    check(`instrument ${name}: no GPU pictures, no credits; the sky behind it is the 2D landing again`, credits === 0 && back, `credits ${credits}, 2D back ${back}`);
    check(`instrument ${name}: no console errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
}

async function run(name, { initScript, after }) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [], infos = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'info') infos.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    if (initScript) await page.addInitScript(initScript);
    await page.goto(`${BASE}/?gl=1&intro=0`, { waitUntil: 'load' });
    await after(page);
    await page.waitForTimeout(1500);
    const state = await page.evaluate(() => {
        const gl = document.querySelector('canvas[data-sky="gl"]');
        const two = document.querySelector('canvas[role="img"]');
        return {
            glHidden: !gl || getComputedStyle(gl).display === 'none' || Number(getComputedStyle(gl).opacity) === 0,
            chips: !!document.querySelector('[data-sky="frames"]'),
            twoD: !!two && two.width > 0,
            text: document.querySelector('[data-sky="sentence"]')?.textContent?.trim().slice(0, 40) ?? '',
            clock: document.querySelector('[data-sky="readout"]')?.textContent?.trim().slice(0, 12) ?? '',
        };
    });
    const png = await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    const lit = await litShare(png);
    check(`${name}: the GPU canvas is gone`, state.glHidden);
    check(`${name}: no frame chips (there is no GPU scene to choose a view of)`, !state.chips);
    check(`${name}: the Canvas 2D landing is on screen and not blank`, state.twoD && lit > 0.01, `lit share ${(lit * 100).toFixed(1)} %`);
    check(`${name}: the clock and the sentence are still there`, state.clock.length > 4 && state.text.length > 10, `"${state.clock}" "${state.text}"`);
    check(`${name}: no console errors`, errors.length === 0, errors.join(' | '));
    console.log(`        console info: ${infos.filter((m) => m.includes('GPU')).join(' | ') || '(none)'}`);
    await ctx.close();
}

// 1. No WebGL2 at all: getContext('webgl2') answers null, as on a browser or a blocklisted GPU without it.
await run('no-webgl2', { initScript: NO_WEBGL, after: (page) => page.waitForTimeout(2500) });

// 2. The GPU context is lost twice: the first loss is survived (the scene rebuilds), the second is permanent.
await run('context-lost-twice', { after: loseTwice });

// 3. and 4. The same, on the Instrument.
await instrument('no-webgl2', { initScript: NO_WEBGL, after: (page) => page.waitForTimeout(2500) });
await instrument('context-lost-twice', { after: loseTwice });

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed. Stills in ${OUT}`);
process.exit(failed ? 1 : 0);
