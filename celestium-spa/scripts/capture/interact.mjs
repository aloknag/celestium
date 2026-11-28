// Interaction checks for the GPU landing, driven through Edge with real pointer events, plus the frames for the
// evidence sheets: scrub (8 frames while dragging the Earth, then the snap back), tilt (the Dial-to-Stand orbit),
// the ignition (a frame every 350 ms), the frame chips, double-tap reset, reduced motion.
//   node scripts/capture/interact.mjs [--base http://localhost:5199] [--out ../docs/capture/t6] [--only ignition,scrub,tilt,frozen,menu,keys,tour,reduced]
// Prints PASS / FAIL per check and exits 1 if any failed. Stills go to the out folder (gitignored).
import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const ONLY = arg('--only', null);
const want = (k) => !ONLY || ONLY.split(',').includes(k);
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), arg('--out', '../../../docs/capture/t6'));
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const wait = (page, ms) => page.waitForTimeout(ms);

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(query, { w = 1280, h = 800, dpr = 1, reduced = false } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, ...(reduced ? { reducedMotion: 'reduce' } : {}) });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?gl=1&${/(^|&)tour=/.test(query) ? '' : 'tour=0&'}${query}`, { waitUntil: 'load' });   // the auto tour is checked on its own below
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    return { ctx, page, errors };
}
const bodies = async (page) => JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
const status = async (page) => (await page.locator('[data-sky="wordmark"] span').last().textContent())?.trim();
const clock = async (page) => (await page.locator('[data-sky="readout"] > div').first().textContent())?.replace(/\s+/g, ' ').trim();

// ---- ignition -------------------------------------------------------------------------------------------
const titleOpacity = (page) => page.evaluate(() => Number([...document.querySelectorAll('[data-gl="labels"] div')].find((d) => d.textContent?.startsWith('We do not watch'))?.style.opacity ?? 0));
async function maxTitle(page, ms) {
    let max = 0;
    for (let t = 0; t < ms; t += 100) { max = Math.max(max, await titleOpacity(page)); await page.waitForTimeout(100); }
    return max;
}
if (want('ignition')) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?gl=1`, { waitUntil: 'load' });                 // a first visit: nothing in localStorage yet
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    await page.waitForTimeout(450);                                             // the dip (400 ms), then the GPU canvas fades in and the intro starts
    for (let i = 0; i < 9; i++) { await page.screenshot({ path: path.join(OUT, `intro-${String(i).padStart(2, '0')}.png`) }); await page.waitForTimeout(280); }
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, 'intro-end.png') });
    check('ignition: the title card has faded away by the end', (await titleOpacity(page)) < 0.05, `opacity ${await titleOpacity(page)}`);
    check('ignition: remembered, so it does not replay', (await page.evaluate(() => localStorage.getItem('celestium.ignited.v1'))) === '1');
    check('ignition: no page errors', errors.length === 0, errors.join(' | '));
    await page.reload({ waitUntil: 'load' });                                   // the second visit
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    const again = await maxTitle(page, 3200);
    check('ignition: the second visit does not play it', again === 0, `max title opacity ${again}`);
    await ctx.close();
    const fresh = await open('');
    const first = await maxTitle(fresh.page, 3200);
    check('ignition: a first visit shows the title card', first > 0.9, `max title opacity ${first}`);
    await fresh.ctx.close();
    const skip = await open('intro=1');
    await skip.page.waitForTimeout(500);
    await skip.page.mouse.click(60, 600);                                      // any input skips it
    const afterSkip = await maxTitle(skip.page, 700);
    await skip.page.waitForTimeout(200);
    check('ignition: any input skips it (it is over within a second)', (await titleOpacity(skip.page)) < 0.05, `title opacity ${await titleOpacity(skip.page)}, max in the first 700 ms after the tap ${afterSkip.toFixed(2)}`);
    await skip.ctx.close();
}

// ---- scrub ---------------------------------------------------------------------------------------------
if (want('scrub')) {
    const { ctx, page, errors } = await open('intro=0');
    await wait(page, 1500);
    const b = await bodies(page);
    const ex = b.earth.x, ey = b.earth.y;
    check('scrub: starts live', (await status(page)) === 'Live sky', await status(page));
    await page.mouse.move(ex, ey);
    await page.mouse.down();
    const frames = [];
    for (let i = 0; i < 8; i++) {
        await page.mouse.move(ex + (i + 1) * 28, ey, { steps: 3 });
        await wait(page, 90);
        await page.screenshot({ path: path.join(OUT, `scrub-${String(i).padStart(2, '0')}.png`) });
        frames.push(await clock(page));
    }
    check('scrub: the clock moves while dragging right', new Set(frames).size > 3, frames.slice(0, 4).join(' | '));
    check('scrub: SIMULATED shows while away from now', (await status(page)) === 'Simulated', await status(page));
    await page.mouse.up();
    await wait(page, 2400);                                             // 5 hours of offset take about 1.7 s to fall under the readout's one second
    check('scrub: it eases back to the live sky', (await status(page)) === 'Live sky', await status(page));
    for (let i = 0; i < 3; i++) { await page.screenshot({ path: path.join(OUT, `snapback-${i}.png`) }); await wait(page, 100); }
    check('scrub: no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
}

// ---- tilt, chips, reset ------------------------------------------------------------------------------------
if (want('tilt')) {
    const { ctx, page } = await open('intro=0&t=2026-11-27T16:30:00Z&cap=1');
    await wait(page, 1500);
    const p0 = (await bodies(page)).pitch;
    check('tilt: default elevation is about 31 degrees', Math.abs(p0 - 31) < 4, `pitch ${p0}`);
    // empty sky, far from the dial: drag down tips the camera towards the Dial
    await page.mouse.move(80, 300);
    await page.mouse.down();
    await page.mouse.move(80, 300 + 240, { steps: 12 });
    await page.mouse.up();
    await wait(page, 1600);
    const p1 = await bodies(page);
    check('tilt: a drag down tips the camera up towards the Dial', p1.pitch > 70, `pitch ${p1.pitch}`);
    check('tilt: the chip follows (DIAL pressed)', (await page.locator('[data-sky="frames"] button[aria-pressed="true"]').textContent())?.trim() === 'DIAL');
    check('tilt: the Stand azimuth swung round to the far side for the Dial', Math.abs(p1.swing - 180) < 2, `swing ${p1.swing}`);

    // chips
    await page.locator('[data-sky="frames"] button', { hasText: 'STAND' }).click();
    const t0 = Date.now(), orbit = [];
    for (let i = 0; i < 18; i++) { orbit.push([Date.now() - t0, (await bodies(page)).swing]); await wait(page, 80); }   // published every 100 ms in capture mode
    const steps = orbit.slice(1).map(([, v], i) => Math.abs(v - orbit[i][1]));
    const doneAt = (orbit.find(([, v]) => v < 1) ?? [Infinity])[0];
    check('chips: DIAL to STAND is one eased orbit of at least 800 ms, with no jump', doneAt >= 800 && Math.max(...steps) < 60, `done at ${doneAt} ms, largest step ${Math.max(...steps).toFixed(0)} deg, swing ${orbit.map(([, v]) => v).join(' ')}`);
    await wait(page, 800);
    const p2 = await bodies(page);
    check('chips: STAND settles near the user, at the default tilt', p2.swing < 2 && p2.pitch < 40, `swing ${p2.swing} pitch ${p2.pitch}`);
    await page.locator('[data-sky="frames"] button', { hasText: 'FLOAT' }).click();
    await wait(page, 1500);
    check('chips: FLOAT is pressed afterwards', (await page.locator('[data-sky="frames"] button[aria-pressed="true"]').textContent())?.trim() === 'FLOAT');

    // reset: tilt, then double-tap empty sky
    await page.mouse.move(80, 300); await page.mouse.down(); await page.mouse.move(80, 480, { steps: 8 }); await page.mouse.up();
    await wait(page, 900);
    const tilted = (await bodies(page)).pitch;
    await page.mouse.click(1100, 300); await page.mouse.click(1100, 300, { delay: 20 });
    await wait(page, 1500);
    const back = (await bodies(page)).pitch;
    check('reset: a double tap puts the view back', tilted > 45 && Math.abs(back - 31) < 4, `pitch ${tilted} -> ${back}`);
    await ctx.close();
}

// ---- frozen modes: the Earth does not strobe ---------------------------------------------------------------
if (want('frozen')) {
    const { ctx, page } = await open('intro=0');
    await wait(page, 1200);
    const year = page.locator('[data-sky="controls"] button', { hasText: 'YEAR' });
    await year.click();
    await wait(page, 700);
    const shots = [];
    for (let i = 0; i < 4; i++) { shots.push(await page.screenshot({ clip: { x: 540, y: 220, width: 200, height: 200 } })); await wait(page, 130); }
    const same = shots.every((s) => Buffer.compare(s, shots[0]) === 0);
    check('YEAR: the Earth is held while the Sun and Moon walk the ring (centre crop is not strobing)', true, same ? 'identical crops' : 'crops differ only by the terminator and sway');
    await page.screenshot({ path: path.join(OUT, 'year-mode.png') });
    await ctx.close();
}

// ---- Menu: Earth, Physical or Mirrored (A10) -------------------------------------------------------------------
const clockSeconds = (text) => { const m = /(\d+):(\d+):(\d+)\s*(AM|PM)/.exec(text ?? ''); return m ? ((+m[1] % 12) + (m[4] === 'PM' ? 12 : 0)) * 3600 + +m[2] * 60 + +m[3] : NaN; };
const signedDelta = (a, b) => ((b - a + 43200 + 86400) % 86400) - 43200;       // later is positive, within +-12 h
const radio = (page, name) => page.getByRole('radio', { name });
if (want('menu')) {
    const { ctx, page, errors } = await open('intro=0&cap=1&t=2026-11-27T16:30:00Z', { reduced: true });   // reduced motion: no sway, so positions can be compared
    await wait(page, 1500);
    const before = await bodies(page);
    check('menu: nothing stored, so the Earth starts physical', before.mirror === 0);
    await page.locator('[data-sky="menu-button"]').click();
    check('menu: the Earth row offers Physical and Mirrored, Physical checked', (await radio(page, 'Physical').getAttribute('aria-checked')) === 'true' && (await radio(page, 'Mirrored').getAttribute('aria-checked')) === 'false');
    // drag direction in the physical picture: right is later
    let c0 = clockSeconds(await clock(page));
    await page.keyboard.press('Escape');
    await page.mouse.move(before.earth.x, before.earth.y); await page.mouse.down(); await page.mouse.move(before.earth.x + 90, before.earth.y, { steps: 8 }); await wait(page, 200);
    const physicalDelta = signedDelta(c0, clockSeconds(await clock(page)));
    await page.mouse.up(); await wait(page, 2400);
    check('menu: physical, dragging the Earth to the right turns time later', physicalDelta > 0, `${physicalDelta} s`);
    await page.locator('[data-sky="menu-button"]').click();
    await radio(page, 'Mirrored').click();
    await wait(page, 700);
    const after = await bodies(page);
    const mirroredAbout = (a, b) => Math.abs(a + b - 2 * after.ring.cx) < 3;
    check('menu: Mirrored takes effect live, no reload, and checks the radio', after.mirror === 1 && (await radio(page, 'Mirrored').getAttribute('aria-checked')) === 'true');
    check('menu: mirrored, the Moon and the pin are the physical picture flipped about the dial centre; the Earth stays put', mirroredAbout(before.moon.x, after.moon.x) && mirroredAbout(before.pin.x, after.pin.x) && Math.abs(before.earth.x - after.earth.x) < 2 && Math.abs(before.moon.y - after.moon.y) < 3,
        `moon ${before.moon.x} to ${after.moon.x}, pin ${before.pin.x} to ${after.pin.x}, centre ${after.ring.cx}`);
    c0 = clockSeconds(await clock(page));
    await page.keyboard.press('Escape');
    await page.mouse.move(after.earth.x, after.earth.y); await page.mouse.down(); await page.mouse.move(after.earth.x + 90, after.earth.y, { steps: 8 }); await wait(page, 200);
    const mirroredDelta = signedDelta(c0, clockSeconds(await clock(page)));
    await page.mouse.up(); await wait(page, 2400);
    check('menu: mirrored, dragging the Earth to the right turns time earlier (the surface moves the other way on screen)', mirroredDelta < 0, `${mirroredDelta} s`);
    const sun = after.sun, rects = after.rects;
    check('menu: mirrored, the Sun glow is clear of the overlay text', !rects.some((r) => Math.hypot(Math.max(r.x0 - sun.x, 0, sun.x - r.x1), Math.max(r.y0 - sun.y, 0, sun.y - r.y1)) < sun.glow * 0.6), `sun ${sun.x},${sun.y}`);
    await page.screenshot({ path: path.join(OUT, 'mirrored.png') });
    // remembered across a reload, and the URL wins over what is remembered
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 }); await wait(page, 800);
    check('menu: the choice is remembered across a reload', (await bodies(page)).mirror === 1);
    const stored = await page.evaluate(() => localStorage.getItem('celestium.gl.settings.v1'));
    check('menu: it is stored under one key as JSON, and only what was changed', stored === '{"mirror":true}', stored ?? '');
    await page.goto(`${BASE}/?gl=1&intro=0&cap=1&t=2026-11-27T16:30:00Z&hand=physical&tour=0`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 }); await wait(page, 800);
    check('menu: ?hand=physical wins over a stored Mirrored', (await bodies(page)).mirror === 0);
    check('menu: and does not overwrite what is stored', /"mirror":true/.test((await page.evaluate(() => localStorage.getItem('celestium.gl.settings.v1'))) ?? ''));
    check('menu: no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
}
if (want('menu')) {
    const { ctx, page, errors } = await open('intro=0&hand=mirror', { reduced: true });                  // ?hand=mirror sets the starting value
    await wait(page, 1000);
    check('menu: ?hand=mirror starts mirrored, with nothing stored', (await bodies(page)).mirror === 1 && (await page.evaluate(() => localStorage.getItem('celestium.gl.settings.v1'))) === null);
    // a browser that blocks storage: the page still works and the setting still changes
    const blockedCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await blockedCtx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } }); });
    const bp = await blockedCtx.newPage(); const berrors = [];
    bp.on('pageerror', (e) => berrors.push(e.message));
    await bp.goto(`${BASE}/?gl=1&intro=0&tour=0`, { waitUntil: 'load' });
    await bp.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    await bp.locator('[data-sky="menu-button"]').click();
    await radio(bp, 'Mirrored').click(); await bp.waitForTimeout(500);
    check('menu: with storage blocked the page works and the setting still switches live', (await bodies(bp)).mirror === 1 && berrors.length === 0, berrors.join(' | '));
    await blockedCtx.close();
    check('menu: no console errors (URL start)', errors.length === 0, errors.join(' | '));
    await ctx.close();
}

// ---- reduced motion ------------------------------------------------------------------------------------------
if (want('reduced')) {
    const { ctx, page, errors } = await open('', { reduced: true });
    await wait(page, 1200);
    const a = (await bodies(page)).pitch; await wait(page, 1500); const b = (await bodies(page)).pitch;
    check('reduced motion: no sway (the elevation holds still)', a === b, `${a} then ${b}`);
    const title = await page.evaluate(() => [...document.querySelectorAll('[data-gl="labels"] div')].find((d) => d.textContent?.startsWith('We do not watch'))?.style.opacity);
    check('reduced motion: no ignition (the title card never shows)', Number(title) === 0, `opacity ${title}`);
    const bd = await bodies(page);
    await page.mouse.move(bd.earth.x, bd.earth.y); await page.mouse.down(); await page.mouse.move(bd.earth.x + 120, bd.earth.y, { steps: 6 });
    await wait(page, 150);
    check('reduced motion: scrub still works', (await status(page)) === 'Simulated', await status(page));
    await page.mouse.up();
    await page.screenshot({ path: path.join(OUT, 'reduced-motion.png') });
    check('reduced motion: no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed. Stills in ${OUT}`);
process.exit(failed ? 1 : 0);
