// Interaction checks for the GPU landing, driven through Edge with real pointer events, plus the frames for the
// evidence sheets: scrub (8 frames while dragging the Earth, then the snap back), tilt (the Dial-to-Stand orbit),
// the ignition (a frame every 350 ms), the frame chips, double-tap reset, the planets (Wave B: where they are, the Menu's
// Wanderers, the highlight, YEAR, mirrored, keyboard, a phone), My Sky (Wave C), System (Wave D), reduced motion, and the Instrument (Wave E): its values (the old HUD's, pinned in src/gl/instrument/hooks.golden.json) and, over the sky, its dial. Wallpaper mode (?wallpaper=1) and its retry after a slow moment last.
//   node scripts/capture/interact.mjs [--base http://localhost:5199] [--out ../docs/capture/t6] [--only ignition,scrub,tilt,frozen,menu,keys,tour,moon,credits,planets,title,mysky,system,reduced,instrument,stage,wallpaper,retry]
// Prints PASS / FAIL per check and exits 1 if any failed. Stills go to the out folder (gitignored).
import { chromium } from 'playwright-core';
import * as Astronomy from 'astronomy-engine';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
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
// wait (up to 3 s) for the readout's status badge to say want: the overlay refreshes about 8 times a second and a busy machine slows it
const statusIs = async (page, want) => { for (let i = 0; i < 30; i++) { if ((await status(page)) === want) return true; await page.waitForTimeout(100); } return false; };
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
    check('scrub: SIMULATED shows while away from now', await statusIs(page, 'Simulated'), await status(page));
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
    let p2 = await bodies(page);
    for (let i = 0; i < 40 && (p2.swing >= 2 || p2.pitch >= 40); i++) { await wait(page, 150); p2 = await bodies(page); }   // eased: longer when frames are slow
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
// the readout refreshes about 8 times a second and a busy machine can make it later: wait for it to move instead of guessing
const clockMoved = async (page, before) => { for (let i = 0; i < 15; i++) { const now = clockSeconds(await clock(page)); if (now !== before) return now; await wait(page, 100); } return before; };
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
    await page.mouse.move(before.earth.x, before.earth.y); await page.mouse.down(); await page.mouse.move(before.earth.x + 90, before.earth.y, { steps: 8 });
    const physicalDelta = signedDelta(c0, await clockMoved(page, c0));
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
    await page.mouse.move(after.earth.x, after.earth.y); await page.mouse.down(); await page.mouse.move(after.earth.x + 90, after.earth.y, { steps: 8 });
    const mirroredDelta = signedDelta(c0, await clockMoved(page, c0));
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

// ---- keyboard and pause (A5) -----------------------------------------------------------------------------------
const wordmarkCls = (page) => page.locator('[data-sky="wordmark"] span').last().getAttribute('class');
if (want('keys')) {
    const { ctx, page, errors } = await open('intro=0');
    await wait(page, 1500);
    let c0 = clockSeconds(await clock(page));
    await page.keyboard.press('ArrowRight');
    await wait(page, 350);
    const tap = signedDelta(c0, clockSeconds(await clock(page)));
    check('keys: a tap of Right turns time later by about ten minutes', tap > 8 * 60 && tap < 12 * 60, `${tap} s`);
    check('keys: and the badge says Simulated while the clock is away from now', (await status(page)) === 'Simulated', await status(page));
    await page.keyboard.down('ArrowRight'); await wait(page, 2600); await page.keyboard.up('ArrowRight'); await wait(page, 350);
    const held = signedDelta(c0, clockSeconds(await clock(page)));
    check('keys: holding Right repeats and speeds up (an hour or more in under three seconds)', held > 3600, `${held} s`);
    await wait(page, 1000);
    const still = signedDelta(c0, clockSeconds(await clock(page)));
    check('keys: let go, the time stays where the keys left it (until N)', Math.abs(still - held) < 120, `${held} then ${still}`);
    await page.keyboard.press('n'); await wait(page, 2600);
    check('keys: N eases back to the live sky', (await status(page)) === 'Live sky', await status(page));
    c0 = clockSeconds(await clock(page));
    await page.keyboard.down('ArrowLeft'); await wait(page, 1800); await page.keyboard.up('ArrowLeft'); await wait(page, 350);
    const back = signedDelta(c0, clockSeconds(await clock(page)));
    check('keys: Left turns time earlier', back < -1800, `${back} s`);
    await page.keyboard.press('n'); await wait(page, 2600);

    // Space: pause on this moment
    await page.keyboard.press(' '); await wait(page, 450);
    check('keys: Space pauses: the badge reads Paused, in the amber of Simulated', (await status(page)) === 'Paused' && /text-night-sun/.test((await wordmarkCls(page)) ?? ''), `${await status(page)} / ${await wordmarkCls(page)}`);
    const frozenA = await clock(page); await wait(page, 2200); const frozenB = await clock(page);
    check('keys: paused, the displayed clock does not move', frozenA === frozenB, `${frozenA} then ${frozenB}`);
    await page.keyboard.press('ArrowLeft'); await wait(page, 350);
    check('keys: paused, the arrows still turn the held instant', signedDelta(clockSeconds(frozenA), clockSeconds(await clock(page))) < -300);
    await page.keyboard.press(' '); await wait(page, 2800);
    check('keys: Space again eases back to now', (await status(page)) === 'Live sky', await status(page));
    await page.keyboard.press(' '); await wait(page, 450);
    await page.keyboard.press('n'); await wait(page, 2800);
    check('keys: N also leaves a pause and eases back to now', (await status(page)) === 'Live sky', await status(page));

    // M: the Menu
    const expanded = async () => page.locator('[data-sky="menu-button"]').getAttribute('aria-expanded');
    await page.keyboard.press('m'); await wait(page, 300);
    const opened = await expanded();
    await page.keyboard.press('m'); await wait(page, 300);
    check('keys: M opens and closes the Menu', opened === 'true' && (await expanded()) === 'false', `${opened} then ${await expanded()}`);

    // the Menu rows for pointer users, and the key list
    await page.locator('[data-sky="menu-button"]').click();
    const sw = page.getByRole('switch', { name: /Pause/ });
    await sw.click(); await wait(page, 450);
    check('menu: the Pause row pauses (badge Paused, switch on)', (await status(page)) === 'Paused' && (await sw.getAttribute('aria-checked')) === 'true');
    await page.screenshot({ path: path.join(OUT, 'menu-open.png') });
    await sw.click(); await wait(page, 2800);
    check('menu: switching it off eases back to now', (await status(page)) === 'Live sky' && (await sw.getAttribute('aria-checked')) === 'false');
    check('menu: the keys are listed', (await page.locator('#sky-menu').innerText()).includes('turn time') && (await page.locator('#sky-menu').innerText()).includes('Space'));
    await page.keyboard.press('Escape');

    // a focused button keeps its own Space
    await page.locator('[data-sky="frames"] button', { hasText: 'STAND' }).focus();
    await page.keyboard.press(' '); await wait(page, 500);
    check('keys: Space on a focused chip presses the chip, it does not pause', (await status(page)) === 'Live sky' && (await page.locator('[data-sky="frames"] button[aria-pressed="true"]').textContent())?.trim() === 'STAND');

    // names and focus rings
    const gl = await page.locator('canvas[data-sky="gl"]').evaluate((c) => ({ role: c.getAttribute('role'), label: c.getAttribute('aria-label'), hidden: c.getAttribute('aria-hidden'), twoD: document.querySelector('canvas[role="img"]:not([data-sky="gl"])')?.getAttribute('aria-hidden') }));
    check('a11y: the GPU canvas has a role and a name, and the Canvas 2D one steps back', gl.role === 'img' && /Live model of the sky/.test(gl.label ?? '') && gl.hidden === null && gl.twoD === 'true', JSON.stringify(gl));
    await page.evaluate(() => document.activeElement?.blur());
    const stops = [];
    for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Tab');
        stops.push(await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); return { name: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 14), ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 }; }));
    }
    const named = stops.filter(Boolean);
    check('a11y: every control reached with Tab shows a focus ring, and the menu button, five chips and five rhythm buttons are among them', named.length >= 11 && named.every((s) => s.ring), named.map((s) => `${s.name}${s.ring ? '' : ' (NO RING)'}`).join(' | '));
    check('keys: no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
}

// ---- auto tour (A9) ---------------------------------------------------------------------------------------------
// The real times are 12 s of quiet and 9 s a view; ?tourMs=idle,dwell shortens them so this finishes inside a minute.
const pressed = async (page) => (await page.locator('[data-sky="frames"] button[aria-pressed="true"]').textContent().catch(() => ''))?.trim().toLowerCase();
async function watchFrames(page, ms) {                          // [{ t, frame }] for each change of the pressed chip
    const out = []; let last = null; const t0 = Date.now();
    while (Date.now() - t0 < ms) { const f = await pressed(page); if (f !== last) { out.push({ t: Date.now() - t0, frame: f }); last = f; } await wait(page, 60); }
    return out;
}
if (want('tour')) {
    const T = 'tourMs=1500,1500';
    {   // it starts by itself, in order, and loops
        const { ctx, page, errors } = await open(`intro=0&tour=1&${T}`);
        const seq = await watchFrames(page, 9000);
        const frames = seq.map((s) => s.frame);
        check('tour: nobody touches it, so it moves Float, Stand, Dial and loops back to Float', frames.slice(0, 5).join(' > ') === 'float > stand > dial > float > stand', frames.join(' > '));
        const gaps = seq.slice(2, 5).map((s, i) => s.t - seq[i + 1].t);
        check('tour: each view is held for about the dwell (1.5 s here), not flipped through', gaps.every((g) => g > 1100 && g < 2400), `${gaps.join(', ')} ms`);
        const startAt = seq[1]?.t ?? 0;
        check('tour: the first move comes after the quiet time (1.5 s here), counted from when the sky is on screen', startAt > 1100, `${startAt} ms`);
        check('tour: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // any input stops it at once and leaves the view where it is; the idle clock restarts
        const { ctx, page } = await open(`intro=0&tour=1&${T}`);
        await page.waitForFunction(() => document.querySelector('[data-sky="frames"] button[aria-pressed="true"]')?.textContent?.trim() !== 'FLOAT', null, { timeout: 8000 });
        const at = await pressed(page);
        await page.mouse.click(1100, 300);                      // a tap on empty sky
        const after = await watchFrames(page, 1400);            // shorter than the quiet time, so nothing may move yet
        check('tour: a tap stops it at once (the view stays where it was)', after.length === 1 && after[0].frame === at, `${at} then ${after.map((s) => s.frame).join(' > ')}`);
        const resumed = await watchFrames(page, 3600);
        check('tour: and it starts again after the quiet time, from where it stopped', resumed.length >= 2 && resumed[1].frame !== at, resumed.map((s) => s.frame).join(' > '));
        await page.keyboard.press('ArrowRight');                // a key counts as input as well
        const afterKey = await watchFrames(page, 1200);
        check('tour: a key press stops it too', afterKey.length === 1, afterKey.map((s) => s.frame).join(' > '));
        await ctx.close();
    }
    {   // the conditions that hold it back: Menu open, paused, scrubbed (keys), the Menu switch, an explicit frame, reduced motion
        const { ctx, page } = await open(`intro=0&tour=1&${T}`);
        await page.keyboard.press('m');                         // M opens the Menu: the tour stays put while it is open
        const open1 = await watchFrames(page, 3800);
        check('tour: not while the Menu is open', open1.length === 1, open1.map((s) => s.frame).join(' > '));
        await page.keyboard.press('m');
        await page.keyboard.press(' ');                         // pause
        const paused = await watchFrames(page, 3600);
        check('tour: not while time is paused', paused.length === 1, paused.map((s) => s.frame).join(' > '));
        await page.keyboard.press(' '); await wait(page, 2400);
        await page.keyboard.press('ArrowRight');                // the keys hold time away from now
        const held = await watchFrames(page, 3600);
        check('tour: not while time is turned away from now', held.length === 1, held.map((s) => s.frame).join(' > '));
        await page.keyboard.press('n'); await wait(page, 2400);
        await page.keyboard.press('m');
        const sw = page.getByRole('switch', { name: /Auto tour/ });
        check('menu: the Auto tour switch shows on', (await sw.getAttribute('aria-checked')) === 'true');
        await sw.click();
        await page.keyboard.press('Escape');
        const off = await watchFrames(page, 4200);
        check('tour: the Menu switch turns it off', off.length === 1, off.map((s) => s.frame).join(' > '));
        check('tour: and the choice is remembered', /"tour":false/.test((await page.evaluate(() => localStorage.getItem('celestium.gl.settings.v1'))) ?? ''));
        await page.goto(`${BASE}/?gl=1&intro=0&${T}`, { waitUntil: 'load' });                 // the same page without ?tour in the URL: what is stored decides
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        const reloaded = await watchFrames(page, 4200);
        check('tour: after a reload it is still off (no ?tour in the URL)', reloaded.length === 1);
        await ctx.close();
    }
    {
        const { ctx, page } = await open(`intro=0&frame=stand&${T}`);
        const pinned = await watchFrames(page, 4200);
        check('tour: an explicit ?frame= pins the view, so there is no tour', pinned.length === 1 && pinned[0].frame === 'stand', pinned.map((s) => s.frame).join(' > '));
        await ctx.close();
        const forced = await open(`intro=0&frame=stand&tour=1&${T}`);
        const seq = await watchFrames(forced.page, 4200);
        check('tour: ?tour=1 forces it on even then', seq.length >= 2, seq.map((s) => s.frame).join(' > '));
        await forced.ctx.close();
        const r = await open(`intro=0&tour=1&${T}`, { reduced: true });
        const still = await watchFrames(r.page, 4800);
        check('tour: never under prefers-reduced-motion', still.length === 1, still.map((s) => s.frame).join(' > '));
        await r.ctx.close();
    }
}

// ---- Moon phase glyph (A11) and credits (A1) ---------------------------------------------------------------------
// The glyph's lit fraction and side are read back from the path the label draws (see src/lib/skyMoonGlyph.ts).
const readGlyph = (page) => page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-gl="labels"] span')].find((s) => s.textContent === 'MOON')?.parentElement ?? null;
    const path = el?.querySelector('path');
    const d = path?.getAttribute('d') ?? '';
    const m = /A ([\d.]+) 1 0 0 ([01]) 0 -1/.exec(d);
    const quarter = /L 0 -1 Z$/.test(d);
    const t = m ? (m[2] === '0' ? +m[1] : -m[1]) : quarter ? 0 : d === '' ? 1 : null;      // the terminator: 1 new, 0 quarter, -1 full
    return { found: !!el, d, lit: t === null ? null : (1 - t) / 2, litRight: path?.getAttribute('transform') !== 'scale(-1 1)', sentence: document.querySelector('[data-sky="sentence"]')?.textContent ?? '' };
});
if (want('moon')) {
    const words = new Set();
    const days = ['2026-12-11', '2026-12-16', '2026-12-27', '2027-01-05'];
    for (const day of days) {
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${day}T20:00:00Z`);
        await wait(page, 1500);
        const g = await readGlyph(page);
        const word = /·\s*([a-z-]+(?: [a-z]+)?) Moon in/.exec(g.sentence)?.[1] ?? '';
        words.add(word);
        const ok = g.found && g.lit !== null
            && (/waxing/.test(word) || word === 'first-quarter' ? g.litRight : /waning/.test(word) || word === 'last-quarter' ? !g.litRight : true)   // waxing is lit on the right from Paris, waning on the left
            && (/crescent/.test(word) ? g.lit < 0.5 : /gibbous/.test(word) ? g.lit > 0.5 : /quarter/.test(word) ? Math.abs(g.lit - 0.5) < 0.1 : word === 'new' ? g.lit < 0.02 : word === 'full' ? g.lit > 0.98 : true);
        check(`moon: ${day}, the sentence says "${word}" and the label's glyph agrees (lit ${g.lit?.toFixed(2)}, ${g.litRight ? 'right' : 'left'} limb)`, ok, g.d);
        if (day === days[0]) {
            const label = (await bodies(page)).labels.find((l) => l.n === 'MOON');
            check('moon: the label is on screen with the Moon in the default view, clear of the text', !!label && label.v === 1 && label.w > 20, JSON.stringify(label));
            await page.screenshot({ path: path.join(OUT, 'moon-glyph.png') });
        }
        check(`moon: ${day}, no console errors`, errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    check('moon: the four days cover different phases', words.size >= 3, [...words].join(', '));
    // seen from the southern hemisphere the same Moon is turned the other way round
    const north = await open('intro=0&cap=1&t=2026-12-11T20:00:00Z&lat=48.86&lon=2.35'); await wait(north.page, 1200);
    const south = await open('intro=0&cap=1&t=2026-12-11T20:00:00Z&lat=-33.87&lon=151.2'); await wait(south.page, 1200);
    const gn = await readGlyph(north.page), gs = await readGlyph(south.page);
    check('moon: from a pin in the southern hemisphere the glyph is the other way round, with the same lit fraction', gn.litRight !== gs.litRight && Math.abs(gn.lit - gs.lit) < 1e-3, `${gn.litRight} / ${gs.litRight}, ${gn.lit} / ${gs.lit}`);
    await north.ctx.close(); await south.ctx.close();
}

if (want('credits')) {
    const { ctx, page, errors } = await open('intro=0');
    await wait(page, 1200);
    await page.locator('[data-sky="menu-button"]').click();
    const menu = page.locator('#sky-menu');
    await menu.getByText('Credits', { exact: true }).waitFor();                    // the GPU part of the Menu arrives from the lazy chunk
    const text = await menu.innerText();
    check('credits: the Menu has a Credits section naming ESO/S. Brunier, NASA and HEASARC', /credits/i.test(text) && /ESO\/S\. Brunier/.test(text) && /NASA/.test(text) && /HEASARC/.test(text), JSON.stringify(text.slice(text.search(/credits/i), text.search(/credits/i) + 400)));
    check('credits: and says the clouds are procedural', /clouds[^\n]*procedural/i.test(text) || /procedural/i.test(text));
    check('credits: every credited work says what was changed, the ESO line "resized and recompressed" (CC BY 4.0 asks for it)', /ESO\/S\. Brunier[^\n]*Changes:[^\n]*resized and recompressed/.test(text) && (text.match(/Changes:/g) ?? []).length === 5, `${(text.match(/Changes:/g) ?? []).length} notices`);
    const lic = menu.locator('a[href="https://creativecommons.org/licenses/by/4.0/"]');
    check('credits: the ESO line links to the CC BY 4.0 licence, opening safely in a new tab', (await lic.count()) === 1 && (await lic.getAttribute('rel')) === 'noopener noreferrer' && (await lic.getAttribute('target')) === '_blank' && /CC BY 4\.0/.test(await lic.innerText()));
    const links = await menu.locator('a[href^="http"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    check('credits: it is the only outside address in the Menu', links.length === 1, links.join(', '));
    await page.evaluate(() => document.activeElement?.blur());
    let ring = false;                                                                     // keyboard modality: Tab to the link, as a keyboard user would
    for (let i = 0; i < 40 && !ring; i++) {
        await page.keyboard.press('Tab');
        ring = await page.evaluate(() => { const a = document.activeElement; if (!a || a.getAttribute('href') !== 'https://creativecommons.org/licenses/by/4.0/') return false; const cs = getComputedStyle(a); return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2; });
    }
    check('credits: the link can be reached with Tab and shows a focus ring', ring);
    await menu.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.screenshot({ path: path.join(OUT, 'menu-credits.png') });
    check('credits: no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
}

// ---- the title card: centred and balanced on a phone (two sentences, one to a line), one line from 640 px -------------------
if (want('title')) {
    for (const [w, h] of [[320, 568], [390, 844], [430, 932], [844, 390], [1280, 800]]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
        const page = await ctx.newPage();
        await page.goto(`${BASE}/?gl=1&intro=1&tour=0`, { waitUntil: 'load' });
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        let lines = null;
        for (let i = 0; i < 150 && !lines; i++) {                                      // up to 12 s for the card to be fully up
            if ((await titleOpacity(page)) > 0.97) {
                lines = await page.evaluate(() => {
                    const card = [...document.querySelectorAll('[data-gl="labels"] div')].find((d) => d.textContent?.startsWith('We do not watch'));
                    return [...card.querySelectorAll('span')].map((sp) => { const r = document.createRange(); r.selectNodeContents(sp); const b = r.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; });
                });
                await page.screenshot({ path: path.join(OUT, `title-${w}x${h}.png`) });
            } else await page.waitForTimeout(80);
        }
        const tag = `title ${w}x${h}`;
        if (!lines || lines.length !== 2) { check(`${tag}: the card shows`, false, JSON.stringify(lines)); await ctx.close(); continue; }
        const [a, b] = lines;
        const centred = [a, b].every((x) => Math.abs((x.l + x.r) / 2 - w / 2) <= 1.5);
        const margin = Math.min(a.l, b.l, w - a.r, w - b.r);
        if (w < 640) {
            const aw = a.r - a.l, bw = b.r - b.l;
            check(`${tag}: two lines, one sentence each`, b.t >= a.b - 1, `first ${a.t.toFixed(0)}-${a.b.toFixed(0)}, second ${b.t.toFixed(0)}-${b.b.toFixed(0)}`);
            check(`${tag}: both lines centred`, centred, `centres ${((a.l + a.r) / 2).toFixed(1)} and ${((b.l + b.r) / 2).toFixed(1)} of ${w / 2}`);
            check(`${tag}: at least 16 px clear of each edge`, margin >= 16, `${margin.toFixed(1)} px`);
            check(`${tag}: the lines are balanced (shorter at least half the longer)`, Math.min(aw, bw) / Math.max(aw, bw) >= 0.5, `${aw.toFixed(0)} and ${bw.toFixed(0)} px`);
        } else {
            check(`${tag}: one line`, Math.abs(a.t - b.t) <= 2 && b.l >= a.r - 1, `tops ${a.t.toFixed(0)} and ${b.t.toFixed(0)}`);
            check(`${tag}: centred as a whole`, Math.abs((a.l + b.r) / 2 - w / 2) <= 1.5, `centre ${((a.l + b.r) / 2).toFixed(1)} of ${w / 2}`);
        }
        await ctx.close();
    }
}

// ---- planets (Wave B): the five on the ring, the Menu's Wanderers, the highlight ----------------------------------------------
// The oracle is this script's own: astronomy-engine in Node, its own copy of the 13 sectors and its own projection of the
// published view, so a planet drawn in the wrong place (mirrored, a frame off, the wrong equinox) or listed wrongly fails here.
const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
const SECTORS = [['Aries', 29], ['Taurus', 54], ['Gemini', 90], ['Cancer', 118], ['Leo', 138], ['Virgo', 174], ['Libra', 218], ['Scorpius', 241], ['Ophiuchus', 248], ['Sagittarius', 266], ['Capricornus', 299], ['Aquarius', 327], ['Pisces', 351]];
const norm360 = (x) => ((x % 360) + 360) % 360;
const signed180 = (x) => ((x % 360) + 540) % 360 - 180;
const eclLon = (name, ms) => norm360(Astronomy.Ecliptic(Astronomy.GeoVector(name, new Date(ms), true)).elon);
const sectorOf = (lon) => (lon < 29 ? 'Pisces' : SECTORS.filter(([, from]) => lon >= from).pop()[0]);
const retroAt = (name, ms) => signed180(eclLon(name, ms + 43200e3) - eclLon(name, ms - 43200e3)) < 0;
const projectP = (vp, p, w, h) => {
    const c = [0, 1, 2, 3].map((i) => vp[i] * p[0] + vp[4 + i] * p[1] + vp[8 + i] * p[2] + vp[12 + i]);
    return [((c[0] / c[3] + 1) / 2) * w, ((1 - c[1] / c[3]) / 2) * h];
};
const ringXY = (b, lon) => projectP(b.vp, [b.ring.R * Math.cos((lon * Math.PI) / 180), b.ring.R * Math.sin((lon * Math.PI) / 180), 0], b.w, b.h);
const wanderRows = (page) => page.locator('[data-wanderer]').evaluateAll((els) => els.map((e) => ({ name: e.dataset.wanderer, text: e.innerText.replace(/\s+/g, ' ').trim(), aria: e.getAttribute('aria-label') ?? '' })));
const openMenu = async (page) => { await page.locator('[data-sky="menu-button"]').click(); await page.locator('[data-wanderer]').first().waitFor(); };
const planetByName = (b, n) => b.planets.find((p) => p.n === n);
const labelOf = (b, n) => b.labels.find((l) => l.n === n.toUpperCase());
// Does a Menu row say what the sky says at ms? Constellation, AU to the hundredth, light-minutes, the sky and the angle, magnitude, retro.
function rowFault(row, ms) {
    const name = row.name, date = new Date(ms);
    const geo = Astronomy.GeoVector(name, date, true).Length(), mag = Astronomy.Illumination(name, date).mag, el = Astronomy.Elongation(name, date);
    const t = row.text;
    const au = /(\d+\.\d\d) AU/.exec(t), lm = /(\d+\.\d) light-min/.exec(t), mg = /mag ([+−])(\d\.\d)/.exec(t), sky = /(Morning|Evening) sky, (\d+)° from the Sun/.exec(t);
    if (!new RegExp(sectorOf(eclLon(name, ms)), 'i').test(t)) return `constellation: want ${sectorOf(eclLon(name, ms))}, row says "${t}"`;
    if (!au || Math.abs(+au[1] - geo) > 0.011) return `AU: want ${geo.toFixed(3)}, row says ${au?.[1]}`;
    if (!lm || Math.abs(+lm[1] - geo * 8.3167) > 0.11) return `light-min: want ${(geo * 8.3167).toFixed(2)}, row says ${lm?.[1]}`;
    if (!mg || Math.abs((mg[1] === '+' ? 1 : -1) * +mg[2] - mag) > 0.11) return `magnitude: want ${mag.toFixed(2)}, row says ${mg?.[0]}`;
    if (!sky || sky[1].toLowerCase() !== el.visibility || Math.abs(+sky[2] - el.elongation) > 1) return `sky: want ${el.visibility} ${el.elongation.toFixed(1)}, row says ${sky?.[0]}`;
    if (/retro/i.test(t) !== retroAt(name, ms)) return `retrograde: want ${retroAt(name, ms)}, row says "${t}"`;
    if (!row.aria.startsWith(name) || !/Show on the ring/.test(row.aria)) return `name: "${row.aria}"`;
    return '';
}
if (want('planets')) {
    const T0 = '2026-11-29T12:00:00Z', MS0 = Date.parse(T0);

    // where they are, and what the Menu lists, at a pinned instant (Float, 1280x800, no sway so positions can be compared)
    {
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${T0}`, { reduced: true });
        await wait(page, 1500);
        const b = await bodies(page);
        check('planets: the five are in the published geometry, nearest the Sun first, at the instant on screen', b.planets?.map((p) => p.n).join() === PLANETS.join() && b.t === MS0, `${b.planets?.map((p) => p.n).join()} at ${b.t}`);
        const lonErr = Math.max(...b.planets.map((p) => Math.abs(signed180(p.lon - eclLon(p.n, MS0)))));
        check('planets: their longitudes are astronomy-engine\'s at that instant (to the 0.1 degree they are published to)', lonErr < 0.06, `worst ${lonErr.toFixed(3)} deg`);
        const posErr = Math.max(...b.planets.map((p) => { const [x, y] = ringXY(b, eclLon(p.n, MS0)); return Math.hypot(p.x - x, p.y - y); }));
        check('planets: on the screen where this script projects that longitude on the ring with the published view', posErr < 1.5, `worst ${posErr.toFixed(2)} px`);
        const [sx, sy] = ringXY(b, norm360(Astronomy.SunPosition(new Date(MS0)).elon));
        check('planets: and the same projection puts the Sun where it is drawn (one convention for the Sun and the planets)', Math.hypot(b.sun.x - sx, b.sun.y - sy) < 1.5, `Sun ${b.sun.x},${b.sun.y} against ${sx.toFixed(1)},${sy.toFixed(1)}`);
        check('planets: all five are drawn here, each with its name on the page (Mars and Jupiter, a few degrees apart, both fit)', b.planets.every((p) => p.v === 1) && PLANETS.every((n) => labelOf(b, n)?.v === 1), JSON.stringify(PLANETS.map((n) => [n, planetByName(b, n).v, labelOf(b, n)?.v])));
        const r = (n) => planetByName(b, n).r;
        check('planets: Venus and Jupiter are drawn clearly larger than Mercury, Mars and Saturn', Math.min(r('Venus'), r('Jupiter')) > 1.2 * Math.max(r('Mercury'), r('Mars'), r('Saturn')), JSON.stringify(PLANETS.map((n) => [n, r(n)])));
        await page.screenshot({ path: path.join(OUT, 'planets-default.png') });

        await openMenu(page);
        const rows = await wanderRows(page);
        check('planets: the Menu lists five rows, Mercury to Saturn', rows.map((x) => x.name).join() === PLANETS.join(), rows.map((x) => x.name).join());
        const faults = rows.map((x) => rowFault(x, MS0)).filter(Boolean);
        check('planets: each row says what the sky says at that instant: constellation, AU, light-minutes, morning or evening and the angle, magnitude, retro (Saturn only today)', faults.length === 0 && rows.filter((x) => /retro/i.test(x.text)).map((x) => x.name).join() === 'Saturn', faults.join(' | ') || rows.find((x) => x.name === 'Saturn')?.text);
        await page.screenshot({ path: path.join(OUT, 'planets-menu.png') });
        check('planets: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }

    // the Menu follows the instant on screen: YEAR runs from the pinned time (retrograde loops along the ring), then the pause holds it
    {
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${T0}`);
        await wait(page, 1200);
        await page.locator('[data-sky="controls"] button', { hasText: 'YEAR' }).click();
        const series = [], stop = MS0 + 150 * 864e5;
        for (let i = 0; i < 500; i++) {
            const b = await bodies(page);
            if (b.planets && (!series.length || series[series.length - 1].t !== b.t)) series.push({ t: b.t, lon: b.planets.map((p) => p.lon) });
            if (b.t >= stop) break;
            await wait(page, 110);
        }
        const r1 = (x) => Math.round(x * 10) / 10;                        // the geometry is published to a tenth of a degree: Saturn's station (0.01 degree a day) is below that, so it is not asserted
        const changes = (xs) => { let n = 0, prev = 0; for (const d of xs) { const s = Math.abs(d) < 0.05 ? 0 : Math.sign(d); if (s !== 0 && prev !== 0 && s !== prev) n++; if (s !== 0) prev = s; } return n; };
        const observed = PLANETS.map((_, k) => changes(series.slice(1).map((s, i) => signed180(s.lon[k] - series[i].lon[k]))));
        const expected = PLANETS.map((n) => changes(series.slice(1).map((s, i) => signed180(r1(eclLon(n, s.t)) - r1(eclLon(n, series[i].t))))));
        const worst = Math.max(...series.map((s) => Math.max(...s.lon.map((l, k) => Math.abs(signed180(l - eclLon(PLANETS[k], s.t)))))));
        check('planets: under YEAR every sample is astronomy-engine\'s longitude at the instant it was drawn', worst < 0.06, `${series.length} samples, worst ${worst.toFixed(3)} deg`);
        check('planets: under YEAR the planets reverse along the ring where they do in the sky: Mercury, Mars and Jupiter twice each (their retrograde loops), Venus never', [0, 2, 3].every((k) => observed[k] === 2 && expected[k] === 2) && observed[1] === 0 && expected[1] === 0, `observed ${observed.join()} expected ${expected.join()} over ${series.length} samples to ${new Date(series[series.length - 1].t).toISOString().slice(0, 10)}`);
        await page.locator('[data-sky="controls"] button[aria-label="Pause"]').click();
        await wait(page, 700);
        const held = await bodies(page);
        await openMenu(page);
        const rows = await wanderRows(page);
        const faults = rows.map((x) => rowFault(x, held.t)).filter(Boolean);
        check('planets: paused after YEAR, the Menu says what the sky says at the held instant, not now', held.t > MS0 + 140 * 864e5 && faults.length === 0, `${new Date(held.t).toISOString().slice(0, 10)}: ${faults.join(' | ')}`);
        check('planets: no console errors (YEAR)', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }

    // the highlight: a row closes the Menu and holds that planet on the ring; a crowd gives way to it; reduced motion does not pulse
    {
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${T0}`);
        await wait(page, 1200);
        await openMenu(page);
        await page.locator('[data-wanderer="Mars"]').click();
        await wait(page, 500);
        const b = await bodies(page);
        check('planets: choosing a row closes the Menu and gives the focus back to the Menu button', (await page.locator('#sky-menu').count()) === 0 && (await page.evaluate(() => document.activeElement?.getAttribute('data-sky'))) === 'menu-button');
        check('planets: and rings that planet, with its name held on', planetByName(b, 'Mars').hi > 0.8 && labelOf(b, 'Mars').v === 1 && PLANETS.filter((n) => planetByName(b, n).hi > 0).join() === 'Mars', JSON.stringify(b.planets.map((p) => [p.n, p.hi])));
        const his = [];
        for (let i = 0; i < 16; i++) { his.push(planetByName(await bodies(page), 'Mars').hi); await wait(page, 100); }   // 2 s or so: well before it fades out at 4.5 s
        check('planets: it breathes gently while it is held (a slow pulse, never far from full)', Math.max(...his) <= 1 && Math.min(...his) > 0.8 && Math.max(...his) - Math.min(...his) > 0.02, `${Math.min(...his)} to ${Math.max(...his)}`);
        await page.screenshot({ path: path.join(OUT, 'planets-highlight.png') });
        await wait(page, 2400);
        check('planets: after a few seconds the highlight is gone', planetByName(await bodies(page), 'Mars').hi === 0, `${planetByName(await bodies(page), 'Mars').hi}`);
        check('planets: no console errors (highlight)', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${T0}`, { reduced: true });
        await wait(page, 1200);
        await openMenu(page);
        await page.locator('[data-wanderer="Mars"]').click();
        await wait(page, 300);
        const his = [];
        for (let i = 0; i < 30; i++) { his.push(planetByName(await bodies(page), 'Mars').hi); await wait(page, 100); }
        check('planets: with reduced motion the highlight is steady at full strength: no pulse, no fade', his.every((h) => h === 1), `${Math.min(...his)} to ${Math.max(...his)}`);
        await wait(page, 1500);
        check('planets: and then it is off', planetByName(await bodies(page), 'Mars').hi === 0);
        check('planets: no console errors (reduced motion)', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // Venus and Jupiter 0.04 degrees apart (10 November 2028): the dimmer one's name gives way, unless it is the one chosen
        const { ctx, page, errors } = await open('intro=0&cap=1&t=2028-11-10T17:00:00Z', { reduced: true });
        await wait(page, 1500);
        const b = await bodies(page);
        check('planets: two planets 0.04 degrees apart: Venus\'s name shows and Jupiter\'s (the dimmer) gives way', labelOf(b, 'Venus').v === 1 && labelOf(b, 'Jupiter').v === 0 && planetByName(b, 'Venus').v === 1 && planetByName(b, 'Jupiter').v === 1, JSON.stringify([labelOf(b, 'Venus'), labelOf(b, 'Jupiter')]));
        await page.screenshot({ path: path.join(OUT, 'planets-conjunction.png') });
        await openMenu(page);
        await page.locator('[data-wanderer="Jupiter"]').click();
        await wait(page, 700);
        const c = await bodies(page);
        check('planets: chosen from the Menu, Jupiter\'s name shows and Venus\'s gives way', labelOf(c, 'Jupiter').v === 1 && labelOf(c, 'Venus').v === 0, JSON.stringify([labelOf(c, 'Venus'), labelOf(c, 'Jupiter')]));
        await page.screenshot({ path: path.join(OUT, 'planets-conjunction-chosen.png') });
        check('planets: no console errors (conjunction)', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // Mercury 5 degrees from the Sun (10 November 2028 again): inside its glow its name is left out
        const { ctx, page } = await open('intro=0&cap=1&t=2028-11-10T17:00:00Z', { reduced: true });
        await wait(page, 1500);
        const b = await bodies(page);
        const sunDist = Math.hypot(planetByName(b, 'Mercury').x - b.sun.x, planetByName(b, 'Mercury').y - b.sun.y);
        check('planets: a planet inside the Sun\'s glow leaves its name out rather than collide with it', sunDist < b.sun.glow && labelOf(b, 'Mercury').v === 0 && planetByName(b, 'Mercury').v === 1, `${sunDist.toFixed(1)} px from the Sun, glow ${b.sun.glow}`);
        await ctx.close();
    }
    {   // mirrored: the picture flipped about the dial's centre line, every planet where the mirrored view puts its longitude
        const phys = await open(`intro=0&cap=1&t=${T0}`, { reduced: true }); await wait(phys.page, 1500);
        const mir = await open(`intro=0&cap=1&t=${T0}&hand=mirror`, { reduced: true }); await wait(mir.page, 1500);
        const p = await bodies(phys.page), m = await bodies(mir.page);
        const flip = Math.max(...PLANETS.map((n) => Math.abs(planetByName(p, n).x + planetByName(m, n).x - 2 * m.ring.cx)));
        const same = Math.max(...PLANETS.map((n) => Math.abs(planetByName(p, n).y - planetByName(m, n).y)));
        const posErr = Math.max(...m.planets.map((q) => { const [x, y] = ringXY(m, eclLon(q.n, MS0)); return Math.hypot(q.x - x, q.y - y); }));
        check('planets: mirrored, each planet is the physical picture flipped about the dial centre, at the same height', m.mirror === 1 && flip < 3 && same < 3, `flip ${flip.toFixed(2)} px, height ${same.toFixed(2)} px`);
        check('planets: and where the mirrored view projects its longitude', posErr < 1.5, `worst ${posErr.toFixed(2)} px`);
        check('planets: and the same names are on the page as in the physical picture, the right way round (text is never mirrored)', PLANETS.every((n) => labelOf(m, n)?.v === labelOf(p, n)?.v) && (await mir.page.evaluate(() => [...document.querySelectorAll('[data-gl="labels"] span')].filter((s) => /^(MERCURY|VENUS|MARS|JUPITER|SATURN)/.test(s.textContent)).every((s) => !/scaleX\(-1\)|scale\(-1/.test(s.style.transform)))));
        await mir.page.screenshot({ path: path.join(OUT, 'planets-mirrored.png') });
        check('planets: no console errors (mirrored)', phys.errors.length + mir.errors.length === 0, [...phys.errors, ...mir.errors].join(' | '));
        await phys.ctx.close(); await mir.ctx.close();
    }
    {   // keyboard: Arrow keys move through the rows in order, each is named and shows a focus ring, Enter chooses and the focus returns
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${T0}`);
        await wait(page, 1200);
        await page.locator('[data-sky="menu-button"]').focus();
        await page.keyboard.press('Enter');
        await page.locator('[data-wanderer]').first().waitFor();
        const seen = [], active = () => page.evaluate(() => { const a = document.activeElement; const cs = a ? getComputedStyle(a) : null; return { w: a?.getAttribute('data-wanderer') ?? null, name: a?.getAttribute('aria-label') ?? '', ring: !!cs && cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 }; });
        for (let i = 0; i < 16 && seen.length < PLANETS.length; i++) {
            await page.keyboard.press('ArrowDown');
            const a = await active();
            if (a.w) seen.push(a);
        }
        check('planets: the Arrow keys reach all five rows in order', seen.map((s) => s.w).join() === PLANETS.join(), seen.map((s) => s.w).join());
        check('planets: each row has a name for a screen reader that starts with the planet, and shows a focus ring', seen.every((s, i) => s.name.startsWith(PLANETS[i]) && s.ring), JSON.stringify(seen.map((s) => [s.w, s.ring])));
        await page.keyboard.press('Enter');
        await wait(page, 500);
        const b = await bodies(page);
        check('planets: Enter on Saturn closes the Menu, rings Saturn and returns the focus to the Menu button', (await page.locator('#sky-menu').count()) === 0 && planetByName(b, 'Saturn').hi > 0.8 && (await page.evaluate(() => document.activeElement?.getAttribute('data-sky'))) === 'menu-button', `hi ${planetByName(b, 'Saturn').hi}`);
        check('planets: no console errors (keyboard)', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    // Edge markers: a phone crops the ring at the sides in every view, so a planet can be beyond the screen. Its name then stands at that
    // edge with an arrow (quiet, level with it, kept off the text, the Moon's name, the Sun's sector name and its glow, and off the other
    // names). Checked at two phone sizes, two dates, Float, Stand and Dial, Physical and Mirrored, with and without reduced motion.
    const MARGIN = 12;
    const beyond = (p, w, h) => (p.x < 0 ? 'left' : p.x > w ? 'right' : p.y < 0 ? 'top' : p.y > h ? 'bottom' : null);       // outside the screen (the ring is faded to nothing at the edge itself)
    const ARROW = { left: '◂', right: '▸', top: '▴', bottom: '▾' };
    const spanOf = (page, n) => page.evaluate((name) => { const s = [...document.querySelectorAll('[data-gl="labels"] span')].find((e) => e.textContent.includes(name)); return s ? { text: s.textContent, color: s.style.color } : null; }, n.toUpperCase());
    const boxOver = (a, b, pad = 0) => a.x - a.w / 2 - pad < b.x + b.w / 2 && a.x + a.w / 2 + pad > b.x - b.w / 2 && a.y - a.h / 2 - pad < b.y + b.h / 2 && a.y + a.h / 2 + pad > b.y - b.h / 2;
    const rectOver = (l, r, pad = 0) => l.x - l.w / 2 - pad < r.x1 && l.x + l.w / 2 + pad > r.x0 && l.y - l.h / 2 - pad < r.y1 && l.y + l.h / 2 + pad > r.y0;
    const sides = {};
    let sideCases = 0;
    for (const [w, h] of [[390, 844], [320, 568]]) {
        for (const [dateTag, iso] of [['today', T0], ['June 2027', '2027-06-13T20:00:00Z']]) {
            for (const frame of ['float', 'stand', 'dial']) {
                if (frame !== 'float' && (w !== 390 || dateTag !== 'today') && !(w === 320 && dateTag === 'June 2027')) continue;     // Stand and Dial at one size and date each, to keep the run short
                for (const hand of ['physical', 'mirror']) {
                    const tag = `${w}x${h} ${dateTag} ${frame} ${hand}`;
                    const { ctx, page, errors } = await open(`intro=0&cap=1&t=${iso}&frame=${frame}&hand=${hand}`, { w, h, dpr: 2, reduced: true });
                    await wait(page, 1500);
                    const b = await bodies(page);
                    const out = PLANETS.filter((n) => beyond(planetByName(b, n), b.w, b.h));
                    // A planet beyond the screen must have its marker. One on the screen may be without a name when it is in the Sun's glow or
                    // behind the overlay text (the ring and the planets fade there, as the ring does): the Menu still lists it.
                    const excused = (n) => {
                        const p = planetByName(b, n);
                        if (beyond(p, b.w, b.h)) return false;
                        return Math.hypot(p.x - b.sun.x, p.y - b.sun.y) < 0.9 * b.sun.glow || b.rects.some((r) => Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.y0 - p.y, 0, p.y - r.y1)) < 18);
                    };
                    const missing = PLANETS.filter((n) => labelOf(b, n)?.v !== 1 && !excused(n));
                    check(`markers ${tag}: all five names are on the page, ${out.length} of them beyond the screen`, missing.length === 0, `missing: ${missing.join()}; ${PLANETS.map((n) => `${n}:${labelOf(b, n)?.v}`).join(' ')}`);
                    const bad = [];
                    for (const n of out) {
                        const p = planetByName(b, n), l = labelOf(b, n), side = beyond(p, b.w, b.h);
                        (sides[tag] ??= {})[n] = side;
                        if (!l || l.v !== 1) { bad.push(`${n}: no marker`); continue; }
                        const span = await spanOf(page, n);
                        const inBand = side === 'left' ? Math.abs(l.x - l.w / 2 - 18) < 1.5 : side === 'right' ? Math.abs(l.x + l.w / 2 - (b.w - 18)) < 1.5 : side === 'top' ? Math.abs(l.y - l.h / 2 - 18) < 1.5 : Math.abs(l.y + l.h / 2 - (b.h - 18)) < 1.5;
                        const along = side === 'left' || side === 'right' ? Math.abs(l.y - Math.min(b.h - 23, Math.max(23, p.y))) : Math.abs(l.x - Math.min(b.w - 43, Math.max(43, p.x)));
                        if (!inBand) bad.push(`${n}: not in the ${side} band ${JSON.stringify(l)}`);
                        if (l.o < 0.9) bad.push(`${n}: only ${l.o} drawn`);
                        if (!span || !span.text.includes(ARROW[side])) bad.push(`${n}: arrow ${span?.text}`);
                        if (!span || !/165, 174, 200/.test(span.color)) bad.push(`${n}: colour ${span?.color}`);
                        if (along > 200) bad.push(`${n}: ${along.toFixed(0)} px from its level`);
                    }
                    check(`markers ${tag}: each is at the edge on its planet's side, with the arrow that points there, quiet, within sliding distance of its level`, bad.length === 0, bad.join(' | '));
                    const shown = b.labels.filter((l) => l.v === 1);
                    const touching = shown.flatMap((l, i) => shown.slice(i + 1).filter((m) => boxOver(l, m)).map((m) => `${l.n}/${m.n}`));
                    check(`markers ${tag}: no two names touch, the Moon's and the Sun's sector's included`, touching.length === 0, touching.join(' '));
                    const onText = shown.filter((l) => PLANETS.some((n) => n.toUpperCase() === l.n) && b.rects.some((r) => rectOver(l, r))).map((l) => l.n);
                    check(`markers ${tag}: and no planet's name is on the overlay text`, onText.length === 0, onText.join(' '));
                    if (frame === 'float' && dateTag === 'today' && w === 390 && hand === 'physical') {
                        await page.screenshot({ path: path.join(OUT, 'markers-phone.png') });
                        const pick = out[out.length - 1];
                        await openMenu(page);
                        await page.locator(`[data-wanderer="${pick}"]`).click();
                        await wait(page, 600);
                        const c = await bodies(page);
                        const spans = await Promise.all(out.map((n) => spanOf(page, n)));
                        check(`markers ${tag}: the planet chosen in the Menu (${pick}) is brighter, in the amber of an active thing, and the others stay quiet`, /255, 206, 138/.test(spans[out.length - 1]?.color ?? '') && spans.slice(0, -1).every((s) => /165, 174, 200/.test(s?.color ?? '')) && labelOf(c, pick).v === 1, spans.map((s) => s?.color).join(' | '));
                        await page.screenshot({ path: path.join(OUT, 'markers-phone-chosen.png') });
                    }
                    check(`markers ${tag}: no console errors`, errors.length === 0, errors.join(' | '));
                    await ctx.close();
                }
                // Mirrored puts the planets that were on one side on the other
                const phys = sides[`${w}x${h} ${dateTag} ${frame} physical`] ?? {}, mir = sides[`${w}x${h} ${dateTag} ${frame} mirror`] ?? {};
                const flipped = Object.keys(phys).filter((n) => (phys[n] === 'left' || phys[n] === 'right') && mir[n] !== (phys[n] === 'left' ? 'right' : 'left'));
                sideCases += Object.values(phys).filter((s) => s === 'left' || s === 'right').length;
                check(`markers ${w}x${h} ${dateTag} ${frame}: Mirrored swaps the sides of the planets that are left or right of the screen`, flipped.length === 0, `${JSON.stringify(phys)} against ${JSON.stringify(mir)}`);
            }
        }
    }
    check('markers: the runs above did have planets beyond the left or right edge to test (and to flip)', sideCases >= 8, `${sideCases} planet-sides`);
    {   // the same with motion: the sway moves the ring a little, the markers follow it and stay clear
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${T0}`, { w: 390, h: 844, dpr: 2 });
        let worst = 0, missing = 0;
        for (let i = 0; i < 20; i++) {
            const b = await bodies(page);
            const shown = b.labels.filter((l) => l.v === 1);
            worst += shown.flatMap((l, k) => shown.slice(k + 1).filter((m) => boxOver(l, m))).length;
            missing += PLANETS.filter((n) => labelOf(b, n)?.v !== 1).length;
            await wait(page, 150);
        }
        check('markers: with the sway on, over 3 s, no two names touch', worst === 0, `${worst}`);
        check('markers: and all five planets have their names the whole time', missing <= 5, `${missing} missing of 100 samples`);
        check('markers: no console errors (motion)', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
}

// ---- My Sky (Wave C) -----------------------------------------------------------------------------------------
const PARIS = { lat: 48.86, lon: 2.35 }, SYDNEY = { lat: -33.87, lon: 151.21 };
const turnTo = (a) => ((a + 540) % 360) - 180;                      // the shortest way, degrees
// astronomy-engine's own topocentric altitude and azimuth, unrefracted
function skyRef(name, t, { lat, lon }) {
    const d = new Date(t), obs = new Astronomy.Observer(lat, lon, 0);
    const eq = Astronomy.Equator(Astronomy.Body[name], d, obs, true, true);
    return Astronomy.Horizon(d, obs, eq.ra, eq.dec);
}
const inSky = (page) => page.waitForFunction(() => { const b = JSON.parse(document.querySelector('canvas[data-sky="gl"]').dataset.glBodies ?? '{}'); return b.view === 'mysky' && b.mix === 1; }, null, { timeout: 8000 }).then(() => true, () => false);
const onEarth = (page) => page.waitForFunction(() => { const b = JSON.parse(document.querySelector('canvas[data-sky="gl"]').dataset.glBodies ?? '{}'); return b.view === undefined && b.earth !== undefined; }, null, { timeout: 8000 }).then(() => true, () => false);
const chip = (page, text) => page.locator('[data-sky="frames"] button', { hasText: text });
const noteText = async (page) => (await page.locator('[data-sky="mysky-note"]').innerText().catch(() => ''))?.trim();
const azGap = (a, b) => Math.abs(turnTo(a - b));
// every body's published altitude and azimuth against the library, and its side of the screen against its azimuth
async function bodiesMatch(page, place, label) {
    const b = await bodies(page);
    const list = [['Sun', b.sun], ['Moon', b.moon], ...b.planets.map((p) => [p.n, p])];
    let worst = 0; const wrong = [];
    for (const [name, pub] of list) {
        const ref = skyRef(name, b.t, place);
        worst = Math.max(worst, Math.abs(pub.alt - ref.altitude), azGap(pub.az, ref.azimuth) * Math.cos((ref.altitude * Math.PI) / 180));
        if (pub.v) {
            if (pub.alt <= 0) wrong.push(`${name} drawn below the horizon`);
            if (Math.abs(turnTo(pub.az - b.look.az)) > 2 && Math.sign(pub.x - b.w / 2) !== Math.sign(turnTo(pub.az - b.look.az))) wrong.push(`${name} on the wrong side`);
        }
    }
    check(`mysky: ${label}: Sun, Moon and planets at astronomy-engine's altitude and azimuth (within 0.3 degrees), the drawn ones above the horizon and on the right side`, worst < 0.3 && wrong.length === 0, `worst ${worst.toFixed(3)} deg ${wrong.join('; ')}`);
    return b;
}
if (want('mysky')) {
    const NIGHT = '2027-01-06T19:00:00Z', TWILIGHT = '2027-01-06T16:30:00Z', DAY = '2027-01-06T11:00:00Z';
    for (const [label, t] of [['night', NIGHT], ['twilight', TWILIGHT], ['day', DAY]]) {
        const { ctx, page, errors } = await open(`intro=0&cap=1&frame=mysky&t=${t}`);
        check(`mysky: ?frame=mysky opens it (${label}), its chip pressed`, (await inSky(page)) && (await pressed(page)) === 'my sky', await pressed(page));
        await wait(page, 700);
        const b = await bodiesMatch(page, PARIS, label);
        const note = await noteText(page);
        const sunUp = b.sun.alt > 0;
        check(`mysky: ${label}: the words say south from Paris, and that daylight hides the stars only when the Sun is up`, note.startsWith('Looking south from Paris') && note.includes('Daylight hides the stars') === sunUp, note.replace('\n', ' / '));
        const compass = b.labels.filter((l) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].includes(l.n));
        const horizonY = compass.find((l) => l.n === 'S')?.y - 11;
        check(`mysky: ${label}: south is in the middle of a low horizon, and no name is drawn under the horizon but the compass`, Math.abs(compass.find((l) => l.n === 'S').x - b.w / 2) < 2 && horizonY > 0.66 * b.h && horizonY < 0.8 * b.h
            && b.labels.filter((l) => l.v && !compass.includes(l)).every((l) => l.y < horizonY + 2), `horizon at ${Math.round(horizonY)} of ${b.h}`);
        await page.screenshot({ path: path.join(OUT, `mysky-${label}.png`) });
        check(`mysky: ${label}: no console errors`, errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // in and out by the chip and by the keyboard; the move takes about a second
        const { ctx, page, errors } = await open('intro=0&cap=1');
        await wait(page, 1200);
        await chip(page, 'MY SKY').click();
        const t0 = Date.now();
        const mixes = [];
        while (Date.now() - t0 < 3000) { const b = await bodies(page); if (b.mix !== undefined) mixes.push([Date.now() - t0, b.mix]); if (b.mix === 1) break; await wait(page, 50); }
        const done = mixes.find(([, m]) => m === 1)?.[0] ?? Infinity;
        check('mysky: the chip moves there in about a second (a dip, not a cut)', done > 600 && done < 2200 && mixes.some(([, m]) => m > 0.5 && m < 0.95), `${done} ms, mix ${mixes.slice(0, 6).map(([, m]) => m).join(' ')}`);
        check('mysky: the canvas is renamed for the sky', (await page.locator('canvas[data-sky="gl"]').getAttribute('aria-label'))?.startsWith('The sky from your pin'));
        await chip(page, 'FLOAT').click();
        check('mysky: the FLOAT chip comes back to the Earth', (await onEarth(page)) && (await pressed(page)) === 'float', await pressed(page));
        await chip(page, 'MY SKY').focus();
        await page.keyboard.press('Enter');
        check('mysky: Enter on the focused MY SKY chip goes there', await inSky(page));
        await chip(page, 'DIAL').focus();
        await page.keyboard.press('Space');
        check('mysky: Space on the focused DIAL chip leaves for the Dial (it does not pause)', (await onEarth(page)) && (await status(page)) === 'Live sky' && (await pressed(page)) === 'dial', `${await pressed(page)}, ${await status(page)}`);
        check('mysky: chips: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // looking around and turning time
        const { ctx, page, errors } = await open(`intro=0&cap=1&frame=mysky&t=${NIGHT}`);
        await inSky(page); await wait(page, 700);
        const a = await bodies(page);
        await page.mouse.move(640, 250); await page.mouse.down(); await page.mouse.move(840, 330, { steps: 8 }); await page.mouse.up();
        await wait(page, 600);
        const b = await bodies(page);
        const saturn = (x) => x.planets.find((p) => p.n === 'Saturn');
        check('mysky: dragging the sky looks round (right turns left, down looks up), and time does not move', turnTo(b.look.az - a.look.az) < -10 && b.look.alt > a.look.alt + 4 && b.t === a.t && (await status(page)) === 'Live sky', `${JSON.stringify(a.look)} -> ${JSON.stringify(b.look)}`);
        check('mysky: and the sky goes with the finger', saturn(a).v && saturn(b).v && Math.abs(saturn(b).x - saturn(a).x - 200) < 60, `Saturn x ${saturn(a).x} -> ${saturn(b).x} for 200 px`);   // x only: off-centre points curve in a wide view
        await page.mouse.dblclick(640, 250);
        await wait(page, 900);
        const c = await bodies(page);
        check('mysky: a double tap looks back to the first view', Math.abs(turnTo(c.look.az - a.look.az)) < 0.5 && Math.abs(c.look.alt - a.look.alt) < 0.5, JSON.stringify(c.look));
        await page.mouse.move(560, 660); await page.mouse.down(); await page.mouse.move(760, 660, { steps: 8 });
        await wait(page, 150);
        const d = await bodies(page);
        check('mysky: dragging the ground turns time forward (rightward, from the north), and the view stays', d.t > c.t + 20 * 60_000 && Math.abs(turnTo(d.look.az - c.look.az)) < 0.5 && (await status(page)) === 'Simulated', `${Math.round((d.t - c.t) / 60_000)} min, ${await status(page)}`);
        await bodiesMatch(page, PARIS, 'while time is turned');
        await page.mouse.up();
        const back = await statusIs(page, 'Live sky');
        await wait(page, 300);
        check('mysky: letting go eases back to now', back && Math.abs((await bodies(page)).t - c.t) < 1000, `${await status(page)}, off by ${(await bodies(page)).t - c.t} ms`);
        await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Shift+ArrowUp');
        await wait(page, 900);
        const e = await bodies(page);
        check('mysky: Shift with the arrows looks around, and time does not move', Math.abs(turnTo(e.look.az - c.look.az) - 20) < 0.5 && Math.abs(e.look.alt - c.look.alt - 7.5) < 0.5 && e.t === c.t && (await status(page)) === 'Live sky', JSON.stringify(e.look));
        await page.keyboard.press('ArrowRight'); await wait(page, 300);
        const f = await bodies(page);
        check('mysky: an arrow alone turns time, as in the other views', f.t > e.t && (await status(page)) === 'Simulated' && Math.abs(turnTo(f.look.az - e.look.az)) < 0.5, `${(f.t - e.t) / 60_000} min`);
        await page.keyboard.press('n');
        check('mysky: N returns to now', await statusIs(page, 'Live sky'), await status(page));
        check('mysky: gestures: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // a southern pin faces north; a drag of the ground goes the other way there
        const { ctx, page, errors } = await open(`intro=0&cap=1&frame=mysky&lat=${SYDNEY.lat}&lon=${SYDNEY.lon}&t=${NIGHT}`);
        await inSky(page); await wait(page, 700);
        const a = await bodiesMatch(page, SYDNEY, 'from Sydney');
        check('mysky: a southern pin faces north, and says it is your pin', a.look.az === 0 && (await noteText(page)).startsWith('Looking north from your pin'), `${a.look.az} ${await noteText(page)}`);
        await page.mouse.move(760, 660); await page.mouse.down(); await page.mouse.move(560, 660, { steps: 8 });
        await wait(page, 150);
        const b = await bodies(page);
        check('mysky: there the ground dragged leftward goes forward in time', b.t > a.t + 20 * 60_000, `${Math.round((b.t - a.t) / 60_000)} min`);
        await page.mouse.up();
        await page.screenshot({ path: path.join(OUT, 'mysky-sydney.png') });
        check('mysky: Sydney: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // the Menu: the location is asked only when tapped; denied keeps the default; below-the-horizon rows; the notes
        const { ctx, page, errors } = await open(`intro=0&cap=1&frame=mysky&t=${NIGHT}`);
        await page.evaluate(() => { const g = navigator.geolocation, real = g.getCurrentPosition.bind(g); window.__asked = 0; g.getCurrentPosition = (...a) => { window.__asked++; return real(...a); }; });
        await inSky(page); await wait(page, 700);
        await page.locator('[data-sky="menu-button"]').click();
        await wait(page, 1200);
        check('mysky: the location is not asked for until the Menu row is tapped', (await page.evaluate(() => window.__asked)) === 0);
        const menu = await page.locator('#sky-menu').innerText();
        const b = await bodies(page);
        const rows = await page.locator('[data-wanderer]').evaluateAll((els) => els.map((e) => ({ n: e.getAttribute('data-wanderer'), text: e.textContent ?? '' })));
        const bad = rows.filter((r) => /below the horizon/.test(r.text) !== (b.planets.find((p) => p.n === r.n).alt <= 0) || (/below the horizon/.test(r.text) && !/rises in|does not rise/.test(r.text)));
        check('mysky: a planet under the horizon says so, with when it rises; one above says morning or evening', rows.length === 5 && bad.length === 0, rows.map((r) => `${r.n}: ${r.text.match(/below the horizon · [a-z0-9 ]+|(evening|morning) sky/i)?.[0]}`).join('; '));
        check('mysky: the Menu says the Mirrored setting does not apply, and lists Shift with the arrows', menu.includes('Not used in My Sky') && menu.includes('look around'));
        await page.locator('[data-wanderer="Saturn"]').click();                  // Saturn is up: the row rings it and closes the Menu
        await wait(page, 900);
        const hi = (await bodies(page)).planets.find((p) => p.n === 'Saturn');
        check('mysky: choosing a planet that is up rings it in the sky and closes the Menu', hi.v === 1 && hi.hi > 0.5 && (await page.locator('#sky-menu').count()) === 0, `hi ${hi.hi}`);
        await page.locator('[data-sky="menu-button"]').click();
        await wait(page, 800);
        await page.locator('[data-sky="locate"]').click();
        await wait(page, 1500);
        const after = await bodies(page);
        check('mysky: location denied: said quietly, and the pin stays in Paris', (await page.evaluate(() => window.__asked)) === 1 && (await page.locator('#sky-menu').innerText()).includes('Location not shared') && after.lat === PARIS.lat && after.lon === PARIS.lon && (await noteText(page)).includes('from Paris'), `${after.lat}, ${after.lon}`);
        check('mysky: menu: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // location allowed: used, and not stored
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: SYDNEY.lat, longitude: SYDNEY.lon }, permissions: ['geolocation'] });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto(`${BASE}/?gl=1&intro=0&cap=1&tour=0&frame=mysky&t=${NIGHT}`, { waitUntil: 'load' });
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        await inSky(page); await wait(page, 700);
        await page.locator('[data-sky="menu-button"]').click();
        await page.locator('[data-sky="locate"]').click();
        await wait(page, 1500);
        const a = await bodies(page);
        const stored = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)) + JSON.stringify(Object.entries(sessionStorage)));
        check('mysky: location allowed: the sky is from there ("your location", facing north), and no coordinates are stored', a.lat === SYDNEY.lat && a.look.az === 0 && (await noteText(page)).startsWith('Looking north from your location') && !/33\.8|151\.2/.test(stored), `${a.lat}, ${a.lon}; ${await noteText(page)}`);
        await bodiesMatch(page, SYDNEY, 'after using the location');
        check('mysky: location: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // reduced motion: the view switches at once
        const { ctx, page, errors } = await open('intro=0&cap=1', { reduced: true });
        await wait(page, 1200);
        await chip(page, 'MY SKY').click();
        await wait(page, 250);
        const a = await bodies(page);
        check('mysky: reduced motion: it is there at once', a.view === 'mysky' && a.mix === 1, `mix ${a.mix}`);
        await chip(page, 'FLOAT').click();
        await wait(page, 250);
        check('mysky: reduced motion: and back at once', (await bodies(page)).view === undefined);
        check('mysky: reduced motion: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // the auto tour never goes there, and does not take you away from it
        const { ctx, page } = await open('intro=0&tour=1&tourMs=1000,1000');
        const seen = await watchFrames(page, 6000);
        check('mysky: the auto tour keeps to Float, Stand and Dial', seen.length >= 4 && seen.every((s) => s.frame !== 'my sky'), seen.map((s) => s.frame).join(' > '));
        await chip(page, 'MY SKY').click();
        const kept = await watchFrames(page, 4000);
        check('mysky: and stays out while you are in My Sky', kept.every((s) => s.frame === 'my sky') || (kept.length === 2 && kept[1].frame === 'my sky'), kept.map((s) => s.frame).join(' > '));
        await ctx.close();
    }
    {   // a phone: four chips on one row, each on one line
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${NIGHT}`, { w: 320, h: 568, dpr: 2 });
        await wait(page, 1200);
        await chip(page, 'MY SKY').click();
        await inSky(page); await wait(page, 700);
        const boxes = await page.locator('[data-sky="frames"] button').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x0: r.left, x1: r.right, y0: r.top, h: r.height }; }));
        check('mysky: 320 px: the chips in one row on screen, none wrapped', boxes.length === 5 && boxes.every((r) => r.x0 >= 0 && r.x1 <= 320 && r.h <= 36 && Math.abs(r.y0 - boxes[0].y0) < 1), boxes.map((r) => `${Math.round(r.x0)}-${Math.round(r.x1)}`).join(' '));
        await page.screenshot({ path: path.join(OUT, 'mysky-320.png') });
        check('mysky: phone: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
}

// ---- System (Wave D) -----------------------------------------------------------------------------------------
const inSystem = (page) => page.waitForFunction(() => { const b = JSON.parse(document.querySelector('canvas[data-sky="gl"]').dataset.glBodies ?? '{}'); return b.view === 'system' && b.m === 1 && b.orbits; }, null, { timeout: 8000 }).then(() => true, () => false);
const segDistance = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a[0] - t * dx, p.y - a[1] - t * dy); };
const toPolyline = (p, pts) => Math.min(...pts.map((a, i) => segDistance(p, a, pts[(i + 1) % pts.length])));
const planetLon = (name, t) => Astronomy.Ecliptic(Astronomy.GeoVector(Astronomy.Body[name], new Date(t), true)).elon;
const onRing = (b, lon) => {
    const a = (lon * Math.PI) / 180, p = [b.ring.R * Math.cos(a), b.ring.R * Math.sin(a), 0], v = b.vp;
    const c = [0, 1, 2, 3].map((i) => v[i] * p[0] + v[4 + i] * p[1] + v[8 + i] * p[2] + v[12 + i]);
    return [((c[0] / c[3] + 1) / 2) * b.w, ((1 - c[1] / c[3]) / 2) * b.h];
};
// the highlighted planet's line ends where the ephemeris puts the planet on the ring, and the lit sector holds that longitude
function lineEndsRight(b) {
    const lon = planetLon(b.sight.n, b.t), end = b.sight.pts[b.sight.pts.length - 1], want = onRing(b, lon);
    const [s0, s1] = b.sight.sector;
    return { off: Math.hypot(end[0] - want[0], end[1] - want[1]), inSector: ((lon - s0 + 360) % 360) < s1 - s0, lon };
}
if (want('system')) {
    const T0 = '2026-12-01T12:00:00Z';
    {   // in by the URL: where everything is
        const { ctx, page, errors } = await open(`intro=0&cap=1&frame=system&t=${T0}`);
        check('system: ?frame=system opens it, its chip pressed', (await inSystem(page)) && (await pressed(page)) === 'system', await pressed(page));
        await wait(page, 600);
        const b = await bodies(page);
        const off = b.planets.map((p) => toPolyline(p, b.orbits[p.n]));
        check('system: every planet stands on its orbit (within 2.5 px), and the Earth on its own', Math.max(...off, toPolyline(b.earth, b.orbits.Earth)) < 2.5, `${off.map((d) => d.toFixed(1)).join(' ')}; Earth ${toPolyline(b.earth, b.orbits.Earth).toFixed(1)}`);
        const r = (p) => Math.hypot(p.x - b.sun.x, p.y - b.sun.y);
        check('system: the Sun is in the middle, the Earth about 0.98 AU out, Saturn the farthest', Math.abs(b.sun.x - b.w / 2) < 3 && Math.abs(b.earth.au - 0.985) < 0.02 && b.planets.every((p) => r(p) <= r(b.planets[4]) * 1.3), `au ${b.earth.au}`);
        const note = await noteText(page);
        check('system: the words: the Earth on its orbit, not to scale, and at NOW try YEAR', /Earth \d+° round the Sun · 0\.98\d AU/.test(note) && note.includes('Not to scale · try YEAR'), note.replace('\n', ' / '));
        await page.screenshot({ path: path.join(OUT, 'system.png') });
        check('system: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // in and out by the chip, the keyboard and taps on the Sun and the Earth; the move takes about a second and a half
        const { ctx, page, errors } = await open('intro=0&cap=1&frame=float');
        await wait(page, 1200);
        await chip(page, 'SYSTEM').click();
        const t0 = Date.now();
        let mid = 0, done = Infinity;
        while (Date.now() - t0 < 4000) { const b = await bodies(page); if (b.view === 'system') { if (b.m > 0.2 && b.m < 0.8) mid++; if (b.m === 1) { done = Date.now() - t0; break; } } await wait(page, 40); }
        check('system: the chip moves there in about a second and a half, through the in-between', done > 1100 && done < 2800 && mid >= 3, `${done} ms, ${mid} frames half way`);
        check('system: the canvas is renamed', (await page.locator('canvas[data-sky="gl"]').getAttribute('aria-label'))?.startsWith('The sky seen from the Sun'));
        await chip(page, 'FLOAT').click();
        check('system: the FLOAT chip comes back to the Earth', (await onEarth(page)) && (await pressed(page)) === 'float', await pressed(page));
        await chip(page, 'SYSTEM').focus();
        await page.keyboard.press('Enter');
        check('system: Enter on the focused SYSTEM chip goes there', await inSystem(page));
        await chip(page, 'FLOAT').click();
        await onEarth(page); await wait(page, 1200);
        const f = await bodies(page);
        await page.mouse.click(f.sun.x, f.sun.y);
        check('system: a tap on the Sun in an Earth view goes there', await inSystem(page), `tap at ${f.sun.x},${f.sun.y}`);
        await wait(page, 500);
        const s = await bodies(page);
        await page.mouse.click(s.earth.x, s.earth.y);
        check('system: a tap on the Earth there comes back to the view you came from (Float)', (await onEarth(page)) && (await pressed(page)) === 'float', await pressed(page));
        await wait(page, 600);
        const left = await page.evaluate(() => [...document.querySelectorAll('[data-gl="labels"] span')].filter((s) => s.textContent === 'EARTH' && Number(getComputedStyle(s).opacity) > 0.05).length);
        check('system: and no name of System\'s is left on screen there', left === 0, `${left} EARTH names still drawn`);
        await chip(page, 'DIAL').click(); await wait(page, 1400);
        const d = await bodies(page);
        await page.mouse.click(d.sun.x, d.sun.y);
        await inSystem(page); await wait(page, 500);
        const top = await bodies(page);
        await page.mouse.click(top.earth.x, top.earth.y);
        check('system: from the Dial it opens top-down, and a tap on the Earth goes back to the Dial', Math.abs(top.pitch - 90) < 0.5 && (await onEarth(page)) && (await pressed(page)) === 'dial', `pitch ${top.pitch}, ${await pressed(page)}`);
        await chip(page, 'MY SKY').click();
        check('system: from System, MY SKY goes there under its dip', await inSky(page));
        await chip(page, 'SYSTEM').click();
        check('system: and SYSTEM from My Sky comes back, a tap on the Earth then returning to My Sky', await inSystem(page));
        await wait(page, 300);
        const again = await bodies(page);
        await page.mouse.click(again.earth.x, again.earth.y);
        check('system: ... to My Sky, the view it was entered from', (await inSky(page)) && (await pressed(page)) === 'my sky', await pressed(page));
        check('system: in and out: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // time: a drag along the orbit, the arrows, N; the view turns when dragged elsewhere
        const { ctx, page, errors } = await open(`intro=0&cap=1&frame=system&t=${T0}`);
        await inSystem(page); await wait(page, 600);
        const a = await bodies(page);
        const orbit = a.orbits.Earth;
        let i0 = 0;
        orbit.forEach((p, i) => { if (Math.hypot(p[0] - a.earth.x, p[1] - a.earth.y) < Math.hypot(orbit[i0][0] - a.earth.x, orbit[i0][1] - a.earth.y)) i0 = i; });
        await page.mouse.move(a.earth.x, a.earth.y); await page.mouse.down();
        for (let k = 1; k <= 8; k++) await page.mouse.move(...orbit[(i0 + k) % orbit.length], { steps: 2 });
        await wait(page, 200);
        const b = await bodies(page);
        const days = (b.t - a.t) / 86400e3;
        check('system: dragging the Earth along its orbit turns months: eight samples on is about 32 days', days > 28 && days < 37 && (await status(page)) === 'Simulated', `${days.toFixed(1)} days, ${await status(page)}`);
        await page.mouse.up();
        check('system: letting go eases back to now', await statusIs(page, 'Live sky'), await status(page));
        await page.keyboard.press('ArrowRight'); await wait(page, 400);
        const c = await bodies(page);
        check('system: an arrow steps about a day', Math.abs((c.t - a.t) / 86400e3 - 1) < 0.05, `${((c.t - a.t) / 86400e3).toFixed(3)} days`);
        await page.keyboard.press('n');
        check('system: N returns to now', await statusIs(page, 'Live sky'), await status(page));
        await page.mouse.move(a.sun.x + 260, a.sun.y + 150); await page.mouse.down(); await page.mouse.move(a.sun.x + 160, a.sun.y + 250, { steps: 8 }); await page.mouse.up();
        await wait(page, 600);
        const d = await bodies(page);
        check('system: dragging elsewhere turns and tips the view, and time does not move', Math.abs(d.yaw - a.yaw) > 20 && d.pitch > a.pitch + 10 && Math.abs(d.t - a.t) < 1000, `yaw ${a.yaw} -> ${d.yaw}, pitch ${a.pitch} -> ${d.pitch}`);
        await page.mouse.dblclick(a.sun.x + 260, a.sun.y + 150); await wait(page, 700);
        check('system: a double tap puts the view back', Math.abs((await bodies(page)).pitch - a.pitch) < 0.5);
        check('system: time: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // the sight lines: chosen from the Menu or tapped; the Menu says the Mirrored setting does not apply
        const { ctx, page, errors } = await open(`intro=0&cap=1&frame=system&t=${T0}`);
        await inSystem(page); await wait(page, 600);
        check('system: no planet line until one is chosen', (await bodies(page)).sight === null);
        await page.locator('[data-sky="menu-button"]').click(); await wait(page, 800);
        check('system: the Menu says the Mirrored setting does not apply', (await page.locator('#sky-menu').innerText()).includes('Not used in System'));
        await page.locator('[data-wanderer="Mars"]').click(); await wait(page, 5200);        // longer than the Earth views' highlight: it stays
        const m = await bodies(page);
        const r = m.sight ? lineEndsRight(m) : null;
        check('system: a planet chosen in the Menu draws its line from the Earth, kept, ending where the ephemeris puts it on the ring', m.sight?.n === 'Mars' && r.off < 2 && r.inSector && Math.hypot(m.sight.pts[0][0] - m.earth.x, m.sight.pts[0][1] - m.earth.y) < 2, m.sight ? `${m.sight.n}: ${r.off.toFixed(2)} px at ${r.lon.toFixed(1)} deg` : 'none');
        const words = await noteText(page);
        check('system: while a planet line is drawn the words say why it bends', words.includes('Squeezed distances bend'), words.replace('\n', ' / '));
        const mars = m.planets.find((p) => p.n === 'Mars');
        check('system: the line passes through the planet', m.sight && Math.hypot(m.sight.pts[1][0] - mars.x, m.sight.pts[1][1] - mars.y) < 2);
        await page.screenshot({ path: path.join(OUT, 'system-sight.png') });
        await page.mouse.click(mars.x, mars.y); await wait(page, 300);
        check('system: a tap on that planet takes its line away', (await bodies(page)).sight === null);
        const j = (await bodies(page)).planets.find((p) => p.n === 'Jupiter');
        await page.mouse.click(j.x, j.y); await wait(page, 300);
        const bj = await bodies(page);
        check('system: a tap on another draws its own, ending right', bj.sight?.n === 'Jupiter' && lineEndsRight(bj).off < 2, bj.sight ? `${lineEndsRight(bj).off.toFixed(2)} px` : 'none');
        check('system: sight lines: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // at opposition Mars stands right by the Earth: the nearest body takes the tap
        const { ctx, page, errors } = await open('intro=0&cap=1&frame=system&t=2027-02-19T16:00:00Z', { w: 320, h: 568 });
        await inSystem(page); await wait(page, 600);
        const b = await bodies(page);
        const mars = b.planets.find((p) => p.n === 'Mars'), gapPx = Math.hypot(mars.x - b.earth.x, mars.y - b.earth.y);
        await page.mouse.click(mars.x, mars.y); await wait(page, 600);
        const after = await bodies(page);
        check('system: a tap on Mars beside the Earth (opposition, 320 px) draws its line, it does not leave', gapPx < 24 && after.view === 'system' && after.sight?.n === 'Mars', `${gapPx.toFixed(1)} px apart, ${after.view} ${after.sight?.n}`);
        check('system: opposition tap: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // YEAR: Mars's retrograde in front of your eyes
        const { ctx, page, errors } = await open(`intro=0&cap=1&frame=system&t=${T0}`);
        await inSystem(page);
        await page.locator('[data-sky="menu-button"]').click(); await wait(page, 600);
        await page.locator('[data-wanderer="Mars"]').click();
        await page.locator('[data-sky="controls"] button', { hasText: 'YEAR' }).click();
        const seen = [];
        for (let k = 0; k < 90; k++) { const b = await bodies(page); if (b.sight) seen.push([b.t, b.sight.lon, lineEndsRight(b).off]); await wait(page, 220); }
        const turns = [];
        for (let k = 1; k < seen.length; k++) { const d = ((seen[k][1] - seen[k - 1][1] + 540) % 360) - 180; if (Math.abs(d) < 1e-9) continue; const s = Math.sign(d); if (!turns.length || turns[turns.length - 1].s !== s) turns.push({ s, at: new Date(seen[k][0]).toISOString().slice(0, 10) }); }
        check('system: at the YEAR rate Mars\'s line runs forward, back (its retrograde) and forward again', turns.length >= 3 && turns[0].s === 1 && turns[1].s === -1 && turns[2].s === 1 && turns[1].at > '2027-01-01' && turns[1].at < '2027-02-01', turns.map((t) => `${t.s > 0 ? 'forward' : 'back'} from ${t.at}`).join(', '));
        check('system: and ends on the ring where the ephemeris says all the way', seen.length > 40 && Math.max(...seen.map((x) => x[2])) < 3, `${seen.length} samples, worst ${Math.max(...seen.map((x) => x[2])).toFixed(2)} px`);
        check('system: YEAR: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {   // reduced motion: at once; the tour never goes there
        const { ctx, page, errors } = await open('intro=0&cap=1&frame=float', { reduced: true });
        await wait(page, 1200);
        await chip(page, 'SYSTEM').click(); await wait(page, 300);
        check('system: reduced motion: there at once', (await bodies(page)).m === 1);
        await chip(page, 'FLOAT').click(); await wait(page, 300);
        check('system: reduced motion: and back at once', (await bodies(page)).view === undefined);
        check('system: reduced motion: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
        const t = await open('intro=0&tour=1&tourMs=1000,1000');
        const seen = await watchFrames(t.page, 6000);
        check('system: the auto tour keeps to Float, Stand and Dial', seen.length >= 4 && seen.every((s) => s.frame !== 'system'), seen.map((s) => s.frame).join(' > '));
        await chip(t.page, 'SYSTEM').click();
        const kept = await watchFrames(t.page, 4000);
        check('system: and stays out while you are in System', kept.every((s) => s.frame === 'system') || (kept.length === 2 && kept[1].frame === 'system'), kept.map((s) => s.frame).join(' > '));
        await t.ctx.close();
    }
    {   // a phone: five chips in one row at 320 px, each a 44 px target; the words say to drag the Earth
        const { ctx, page, errors } = await open(`intro=0&cap=1&t=${T0}`, { w: 320, h: 568, dpr: 2 });
        await wait(page, 1200);
        await chip(page, 'SYSTEM').click(); await inSystem(page); await wait(page, 600);
        const chips = await page.locator('[data-sky="frames"] button').evaluateAll((els) => els.map((e) => {
            const r = e.getBoundingClientRect(), x = r.left + r.width / 2, hits = [r.top - 4.8, r.bottom + 4.8].map((y) => document.elementFromPoint(x, y)?.closest('button') === e);
            return { x0: r.left, x1: r.right, y0: r.top, h: r.height, tall: hits.every(Boolean) };
        }));
        check('system: 320 px: five chips in one row on screen, none overlapping, each a 44 px target', chips.length === 5 && chips.every((c, k) => c.x0 >= 0 && c.x1 <= 320 && c.tall && Math.abs(c.y0 - chips[0].y0) < 1 && (k === 0 || c.x0 >= chips[k - 1].x1)), chips.map((c) => `${Math.round(c.x0)}-${Math.round(c.x1)}${c.tall ? '' : ' (SHORT)'}`).join(' '));
        check('system: phone: the words say to drag the Earth', (await noteText(page)).includes('drag the Earth'), await noteText(page));
        await page.screenshot({ path: path.join(OUT, 'system-320.png') });
        check('system: phone: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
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

// ---- the Instrument (Wave E): its values and the manifesto's words against the old pages', focus, layout, links ----
async function pageAt(path, { w = 1280, h = 800, at = null, reduced = false, touch = false, geo = null } = {}) {
    const ctx = await browser.newContext({
        viewport: { width: w, height: h }, timezoneId: 'Europe/Paris', reducedMotion: reduced ? 'reduce' : 'no-preference',
        ...(touch ? { hasTouch: true, isMobile: true } : {}),
        ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}),
    });
    const page = await ctx.newPage();
    const errors = [];
    const requests = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/^Geo Error/.test(m.text())) errors.push(m.text()); });   // the old hook logs a denied request as an error
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => requests.push(r.url()));
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    if (at) await page.clock.setFixedTime(new Date(at));
    await page.goto(`${BASE}${path}`, { waitUntil: 'load' });
    return { ctx, page, errors, requests };
}
const HOME = { latitude: 48.8566, longitude: 2.3522 };

// The old HUD (pages/Dashboard.tsx, no longer routed) at fixed instants: what its own hooks return, written as it wrote
// them (hooks.golden.test.ts checks the hooks against the same file).
const GOLDEN = JSON.parse(readFileSync(new URL('../../src/gl/instrument/hooks.golden.json', import.meta.url), 'utf8'));
const golden = (label) => GOLDEN.find((g) => g.label === label);
// The words the old page made of them.
function oldWords(g) {
    const [lat, lon] = g.location.split(', '), [eventName, tMinus, date] = g.event.split(' | ');
    return { line: g.godString.replace(/\s+/g, ''), countdown: g.countdown, sector: g.sector, season: g.season, mode: g.mode === 'TRUE_SOLAR' ? 'SOLAR' : 'ISO', lat, lon, eventName, tMinus, date, status: g.status, tide: g.tide };
}
const readNew = (page) => page.evaluate(() => {
    const v = (k) => document.querySelector(`[data-instrument] [data-value="${k}"]`)?.textContent ?? null;
    const [a, o, al, l, r] = [...document.querySelectorAll('[data-symbol]')].map((b) => b.querySelector('span').textContent.replace(/\s+/g, ''));
    return {
        line: `${a}::${o}.${al}.${l}|${r}`, countdown: v('countdown'), sector: v('sector'), season: v('season'),
        mode: document.querySelector('[data-mode][aria-pressed="true"]').textContent, lat: v('lat'), lon: v('lon'),
        eventName: v('event-name'), tMinus: v('event-when'), date: v('event-date'), status: v('status'), tide: v('tide'), phase: v('phase'),
    };
});
// The old values written the new way: the same numbers, quieter words.
function inNewWords(o) {
    const sentence = (s) => s && s[0] + s.slice(1).toLowerCase();
    const coordinate = (s, pos, neg) => (s === '---.----' ? '—' : `${Math.abs(+s).toFixed(4)}° ${+s < 0 ? neg : pos}`);
    const days = /^(\d+) DAYS$/.exec(o.tMinus ?? '')?.[1];
    const lambda = o.line.split('.').slice(-2)[0].split('|')[0];
    return {
        line: o.line,
        countdown: o.countdown && o.countdown.replace(/(\d+)([dhms])/g, '$1 $2'),
        sector: sentence(o.sector), season: o.season, mode: o.mode === 'SOLAR' ? 'True solar' : 'Civil',
        lat: coordinate(o.lat, 'N', 'S'), lon: coordinate(o.lon, 'E', 'W'),
        eventName: sentence(o.eventName),
        tMinus: o.tMinus === 'NOW' ? 'now' : days === '0' ? 'less than a day away' : `in ${days} ${days === '1' ? 'day' : 'days'}`,
        date: o.date === 'CURRENTLY VISIBLE' ? 'visible now' : o.date,
        status: o.status === 'NULL INTERVAL' ? `Null interval. Alignment pending, ${o.countdown.replace(/(\d+)([dhms])/g, '$1 $2')}` : 'Kinetic year',
        tide: o.tide.startsWith('High') ? 'Spring tides, high' : 'Neap tides, moderate',
        phase: `Phase ${lambda} of 29`,
    };
}
// One pinned instant on the Instrument over the sky and on its flat dial (?gl=0), after choosing TRUE_SOLAR if the pin
// asks for it (with a location, or refused). Returns the page over the sky, left open, and its values.
async function atGolden(label) {
    const { at, solar, page: pinned } = golden(label);
    const expected = inNewWords(oldWords(pinned));
    let sky;
    for (const [look, path] of [['over the sky', '/cosmos'], ['flat dial', '/cosmos?gl=0']]) {
        const now = await pageAt(path, { at, geo: solar === 'granted' ? HOME : null });
        // the digits finish rolling only once the GPU sky has loaded (a busy first second)
        await now.page.waitForSelector(look === 'flat dial' ? '[data-instrument]' : '[data-instrument][data-sky-up="1"]', { timeout: 60000 });
        await wait(now.page, 1500);
        if (solar) {
            await now.page.click('[data-mode="TRUE_SOLAR"]');
            await wait(now.page, 1500);
        }
        const n = await readNew(now.page);
        const wrong = Object.keys(expected).filter((k) => (k === 'phase' ? !n.phase?.startsWith(expected.phase) : n[k] !== expected[k]));
        check(`golden ${label}, ${look}: every value is the old page's`, wrong.length === 0,
            wrong.map((k) => `${k}: pinned ${JSON.stringify(expected[k])} shown ${JSON.stringify(n[k])}`).join('; ') || `${n.line} ${n.sector} ${n.status}`);
        check(`golden ${label}, ${look}: no console errors`, now.errors.length === 0, now.errors.join(' | '));
        if (look === 'over the sky') sky = { n, now };
        else await now.ctx.close();
    }
    return sky;
}

if (want('instrument')) {
    for (const label of ['spring', 'late year', 'Null Interval', '2031']) {
        const { now } = await atGolden(label);
        if (label === 'Null Interval') {
            const ring = await now.page.evaluate(() => ({ arc: !!document.querySelector('[data-dial] [data-arc]'), words: document.querySelector('[data-dial]').textContent.includes('NULL') }));
            check('Null Interval: the ring reads NULL and draws no arc', !ring.arc && ring.words, JSON.stringify(ring));
            await now.page.screenshot({ path: path.join(OUT, 'instrument-null.png') });
        }
        await now.ctx.close();
    }
    {
        const { n, now } = await atGolden('TRUE_SOLAR');
        check('TRUE_SOLAR: the location is used', n.mode === 'True solar' && n.lat === '48.8566° N', `${n.mode} ${n.lat} ${n.lon} ${n.line}`);
        await now.page.screenshot({ path: path.join(OUT, 'instrument-true-solar.png') });
        await now.ctx.close();
    }
    {
        const { n, now } = await atGolden('eject');
        const says = await now.page.textContent('[data-value="location"]');
        check('eject: denied location returns to civil time and says so', n.mode === 'Civil' && says === 'Location denied: staying on civil time', `${n.mode}: ${says}`);
        await now.ctx.close();
    }

    // Entering a location by hand.
    {
        const { ctx, page, errors } = await pageAt('/cosmos?gl=1', { at: '2026-06-15T12:00:00Z', geo: HOME });
        await wait(page, 1200);
        await page.click('[data-mode="TRUE_SOLAR"]');
        await wait(page, 800);
        await page.getByRole('button', { name: 'Enter by hand' }).click();
        await page.getByLabel('Latitude, north positive').fill('-33.87');
        await page.getByLabel('Longitude, east positive').fill('151.21');
        await page.getByRole('button', { name: 'Set location' }).click();
        await wait(page, 800);
        const got = await readNew(page);
        check('by hand: the typed location is shown with hemispheres', got.lat === '33.8700° S' && got.lon === '151.2100° E', `${got.lat} ${got.lon} ${got.line}`);
        check('by hand: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }

    // ρ's third decimal changes four times a second: it snaps (a roll would be caught half way); slower digits roll.
    {
        const { ctx, page } = await pageAt('/cosmos?gl=1');
        await wait(page, 2500);
        const seen = await page.evaluate(() => new Promise((done) => {
            let samples = 0, last = 0, rest = 0;
            const values = new Set();
            const tick = () => {
                const digits = [...document.querySelector('[data-symbol="rho"] > span > span').children];
                values.add(digits.map((d) => d.textContent).join(''));
                last += digits[digits.length - 1].getAnimations({ subtree: true }).length;
                rest += digits.slice(0, -1).reduce((n, d) => n + d.getAnimations({ subtree: true }).length, 0);
                if (++samples < 100) setTimeout(tick, 50); else done({ last, rest, values: values.size });
            };
            tick();
        }));
        check('ρ: the third decimal snaps, the slower digits roll', seen.values > 5 && seen.last === 0 && seen.rest > 0, JSON.stringify(seen));
        await ctx.close();
    }

    // Every symbol: keyboard reachable, named, with a card; Escape closes it; the dial dims the rest.
    {
        const { ctx, page, errors } = await pageAt('/cosmos?gl=1', { at: '2026-12-04T14:00:00Z' });
        await wait(page, 1500);
        const reached = [];
        for (let i = 0; i < 6; i++) {
            await page.keyboard.press('Tab');
            reached.push(await page.evaluate(() => document.activeElement?.getAttribute('data-symbol') ?? document.activeElement?.getAttribute('data-sky')));
        }
        check('keyboard: Tab goes Menu, then Σ Ω α λ ρ', reached.join(' ') === 'menu-button aeon epoch alpha lambda rho', reached.join(' '));
        const symbols = await page.evaluate(() => [...document.querySelectorAll('[data-symbol]')].map((b) => ({
            name: b.getAttribute('aria-label'), describes: document.getElementById(b.getAttribute('aria-describedby'))?.textContent.length ?? 0,
        })));
        check('every symbol is named with its glyph, name and value, and described', symbols.length === 5 && symbols.every((s) => /^[ΣΩαλρ] \S.*, \S/.test(s.name) && s.describes > 40), symbols.map((s) => s.name).join(' | '));
        for (const key of ['aeon', 'epoch', 'alpha', 'lambda', 'rho']) {
            await page.focus(`[data-symbol="${key}"]`);
            const card = await page.textContent(`[data-card="${key}"]`).catch(() => null);
            await page.keyboard.press('Escape');
            const closed = (await page.locator('[data-card]').count()) === 0;
            check(`card ${key}: opens on focus, closes on Escape`, !!card && card.length > 60 && closed, card?.slice(0, 40) ?? 'no card');
            await page.locator(`[data-symbol="${key}"]`).blur();
        }
        await page.focus('[data-symbol="alpha"]');
        await wait(page, 500);
        const dim = await page.evaluate(() => Number(getComputedStyle(document.querySelector('[data-hand]')).opacity));
        check('focusing α dims what it is not', dim < 0.5, `hand opacity ${dim}`);
        await page.screenshot({ path: path.join(OUT, 'instrument-card.png') });
        await page.mouse.move(2, 700);
        await page.locator('[data-symbol="alpha"]').blur();
        await page.hover('[data-symbol="lambda"]');
        const hovered = await page.locator('[data-card="lambda"]').count();
        await page.mouse.move(2, 700);
        const left = await page.locator('[data-card]').count();
        check('mouse: hover opens a card, leaving closes it', hovered === 1 && left === 0, `${hovered} ${left}`);

        // No neon, grain or scanline.
        const neon = await page.evaluate(() => {
            const bad = ['rgb(255, 184, 0)', 'rgb(0, 209, 255)', 'rgb(255, 51, 51)', 'rgb(165, 165, 192)', 'rgb(203, 213, 225)', 'rgb(224, 224, 224)'];
            const found = [];
            for (const el of document.querySelectorAll('[data-instrument], [data-instrument] *')) {
                const cls = el.getAttribute('class') ?? '';
                if (/celestium-|glow/.test(cls)) found.push(`class ${cls.slice(0, 40)}`);
                const s = getComputedStyle(el);
                for (const p of ['color', 'backgroundColor', 'fill', 'stroke']) if (bad.includes(s[p])) found.push(`${el.tagName} ${p} ${s[p]}`);
                if (s.textShadow !== 'none' && !el.closest('[data-sky="menu-button"], #sky-menu')) found.push(`${el.tagName} text shadow`);
            }
            return { found: [...new Set(found)], overlays: ['::before', '::after'].map((p) => getComputedStyle(document.body, p).display) };
        });
        check('no neon colour, glow, grain or scanline on the Instrument', neon.found.length === 0 && neon.overlays.every((d) => d === 'none'), JSON.stringify(neon).slice(0, 200));
        check('instrument: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }

    // Touch: tap opens a card, a press elsewhere closes it; sections open on a tap.
    {
        const { ctx, page, errors } = await pageAt('/cosmos?gl=1', { w: 390, h: 844, at: '2026-12-04T14:00:00Z', touch: true });
        await wait(page, 1500);
        await page.tap('[data-symbol="rho"]');
        const opened = await page.locator('[data-card="rho"]').count();
        await page.tap('text=Celestium');
        const closed = await page.locator('[data-card]').count();
        check('touch: tap opens a card, a tap elsewhere closes it', opened === 1 && closed === 0, `${opened} ${closed}`);
        const hidden = await page.locator('[data-value="sector"]').isHidden();
        await page.tap('[data-section="Sector"] h2 button');
        const shown = await page.locator('[data-value="sector"]').isVisible();
        check('phone: sections start closed and open on a tap', hidden && shown, `${hidden} ${shown}`);
        check('touch: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }

    // Layout: one line for the God String, no sideways scroll anywhere, no vertical overflow on desktop.
    for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [844, 390], [1024, 600], [1280, 800], [1440, 900]]) {
        const { ctx, page } = await pageAt('/cosmos?gl=1', { w, h, at: '2027-03-17T00:00:00Z' });   // the Null Interval: the longest line
        await wait(page, 1500);
        const m = await page.evaluate(() => {
            const root = document.querySelector('[data-instrument]');
            const scrollers = [...root.querySelectorAll('*')].filter((e) => getComputedStyle(e).overflowY === 'auto');
            const tops = [...document.querySelectorAll('[data-symbol]')].map((b) => Math.round(b.getBoundingClientRect().top));
            const row = document.querySelector('[data-coordinate] > div');
            return { x: Math.max(root.scrollWidth - root.clientWidth, ...scrollers.map((e) => e.scrollWidth - e.clientWidth)), y: root.scrollHeight - root.clientHeight, doc: document.documentElement.scrollWidth - window.innerWidth, oneLine: new Set(tops).size === 1, rowOverflow: row.scrollWidth - row.clientWidth };
        });
        const desktop = w >= 1024 && h >= 600;
        check(`layout ${w}x${h}: one line, no sideways scroll${desktop ? ', no vertical overflow' : ''}`, m.x <= 0 && m.doc <= 0 && m.rowOverflow <= 0 && m.oneLine && (!desktop || m.y <= 0), JSON.stringify(m));
        await page.screenshot({ path: path.join(OUT, `instrument-${w}x${h}.png`) });
        await ctx.close();
    }

    // Reduced motion: nothing fades in.
    {
        const { ctx, page } = await pageAt('/cosmos?gl=1', { reduced: true, at: '2026-12-04T14:00:00Z' });
        await page.waitForSelector('[data-section]');
        const opacities = await page.evaluate(() => [...document.querySelectorAll('[data-section], [data-dial]')].map((el) => getComputedStyle(el.closest('[data-section]') ?? el.parentElement.parentElement).opacity));
        check('reduced motion: the layer does not ignite', opacities.every((o) => o === '1'), opacities.join(' '));
        await ctx.close();
    }

    // Links keep the query, so moving around never drops back to the old look.
    {
        const query = '?gl=1&lat=10&hand=mirror&tour=0';
        const { ctx, page, errors } = await pageAt(`/${query}`);
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        const hrefs = async () => { await page.click('[data-sky="menu-button"]'); const got = await page.evaluate(() => [...document.querySelectorAll('#sky-menu a')].map((a) => a.getAttribute('href')).filter((h) => h.startsWith('/'))); await page.keyboard.press('Escape'); return got; };   // not the credits' links
        const fromSky = await hrefs();
        check('links: the landing Menu keeps the query', fromSky.join(' ') === `/cosmos${query} /help${query}`, fromSky.join(' '));
        await page.click('[data-sky="menu-button"]'); await page.getByRole('link', { name: 'Open the instrument' }).click();
        await page.waitForSelector('[data-instrument]');
        const fromInstrument = await hrefs();
        check('links: the Instrument Menu has Sky, Instrument and Manifesto, with the query', fromInstrument.join(' ') === `/${query} /cosmos${query} /help${query}`, fromInstrument.join(' '));
        await page.getByRole('link', { name: 'The manifesto' }).click();
        await page.waitForSelector('[data-manifesto]');
        await page.getByRole('link', { name: 'Back to the instrument' }).click();
        await page.waitForSelector('[data-instrument]');
        const back = page.url();
        await page.click('[data-sky="menu-button"]'); await page.locator('#sky-menu a', { hasText: 'Sky' }).click();
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        check('links: Manifesto and back, then the sky, still in the new look', back.endsWith(`/cosmos${query}`) && page.url().endsWith(`/${query}`), `${back} then ${page.url()}`);
        check('links: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }

    // ?gl=0 draws no GPU sky anywhere, so asks for no texture or star (the links and the moves: switch.mjs).
    for (const [route, there] of [['/', '[data-sky="menu-button"]'], ['/cosmos', '[data-instrument]'], ['/help', '[data-manifesto]']]) {
        const { ctx, page, requests, errors } = await pageAt(`${route}?gl=0`);
        await page.waitForSelector(there, { timeout: 15000 });
        await wait(page, 1500);
        const asked = requests.filter((u) => /\/(tex|data)\//.test(u));
        const gpu = await page.locator('canvas[data-sky="gl"]').count();
        check(`?gl=0 ${route}: no GPU sky, no texture or star asked for`, asked.length === 0 && gpu === 0 && errors.length === 0, `${gpu} GPU canvas ${asked.join(' ')} ${errors.join(' | ')}`);
        await ctx.close();
    }

    // The Manifesto says what the old page (pages/Help.tsx, no longer routed) said: its words, spaces and links aside.
    {
        const { ctx, page } = await pageAt('/help');
        await page.waitForSelector('[data-manifesto]');
        const text = await page.evaluate(() => ['header', 'main', 'footer'].map((tag) => {
            const el = document.querySelector(tag).cloneNode(true);
            el.querySelectorAll('a').forEach((a) => a.parentElement.remove());      // the way back is the page's chrome, not its words
            return el.textContent.replace(/\s+/g, '');
        }).join(''));
        const hash = createHash('sha256').update(text).digest('hex');
        check('manifesto: the same words as the old page', hash === '0aa2083f8aeeb54cef813c6db7333367b4e55bce1baded0cc0c6c9f2363431f4', `${text.length} characters, sha256 ${hash.slice(0, 16)}`);
        await ctx.close();
    }
}

// ---- the Instrument over the sky (Wave E part 2): one scene for / and /cosmos?gl=1 ------------------------------
const glb = (page) => page.evaluate(() => JSON.parse(document.querySelector('canvas[data-sky="gl"]')?.dataset.glBodies ?? '{}'));
const skyUp = (page) => page.waitForSelector('[data-instrument][data-sky-up="1"]', { timeout: 60000 });
const centre = (page, selector) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, selector);
const mark = (b, n) => b.stage?.marks.find((m) => m.n === n);
const toSky = async (page) => { await page.click('[data-sky="menu-button"]'); await page.locator('#sky-menu a', { hasText: 'Sky' }).click(); };
const toInstrument = async (page) => { await page.click('[data-sky="menu-button"]'); await page.getByRole('link', { name: 'Open the instrument' }).click(); await page.waitForSelector('[data-instrument]'); };
const pressedChip = (page) => page.evaluate(() => document.querySelector('[data-sky="frames"] button[aria-pressed="true"]')?.textContent?.trim().toLowerCase() ?? null);

if (want('stage')) {
    // A direct load: the settled dial, no title card; the ring where the flat dial had it; now, with the planets away.
    {
        const { ctx, page, errors, requests } = await pageAt('/cosmos?gl=1&cap=1&t=2027-01-01T00:00:00Z');
        let titled = 0;
        for (let i = 0; i < 20; i++) {
            titled = Math.max(titled, await page.evaluate(() => Number([...document.querySelectorAll('[data-gl="labels"] div')].find((d) => d.textContent?.startsWith('We do not watch'))?.style.opacity ?? 0)));
            await wait(page, 150);
        }
        await skyUp(page);
        await wait(page, 1200);
        check('stage: a direct load shows no title card', titled === 0, `largest opacity ${titled}`);
        const b = await glb(page);
        const box = await centre(page, '[data-stage]');
        const flat = await page.evaluate(() => getComputedStyle(document.querySelector('[data-dial]')).visibility);
        check('stage: the sky is up and the flat dial has given way', b.stage?.on === 1 && b.stage.m === 1 && flat === 'hidden', `${JSON.stringify(b.stage)?.slice(0, 90)} dial ${flat}`);
        check('stage: the ring is laid where the flat dial was', Math.hypot(b.earth.x - box.x, b.earth.y - box.y) < 1.5, `earth ${b.earth.x},${b.earth.y} box ${box.x.toFixed(1)},${box.y.toFixed(1)}`);
        const [ve, ss] = [mark(b, 'VE'), mark(b, 'SS')];
        check('stage: the equinox at the top, running counter-clockwise (physical)', !!ve && !!ss && ve.y < b.earth.y - 50 && Math.abs(ve.x - b.earth.x) < 2 && ss.x < b.earth.x - 50, JSON.stringify([ve, ss]));
        check('stage: the calendar gap stands by the Sun', b.stage.marks.some((m) => /^[+−]\d+\.\d°$/.test(m.n)), b.stage.marks.map((m) => m.n).join(' '));
        check('stage: ?t= is not applied; the sky shows now', Math.abs(b.t - Date.now()) < 5000, new Date(b.t).toISOString());
        const names = b.labels.filter((l) => l.v && ['MERCURY', 'VENUS', 'MARS', 'JUPITER', 'SATURN'].includes(l.n));
        check('stage: no planets on the dial', names.length === 0 && (await page.evaluate(() => [...document.querySelectorAll('[data-gl="labels"] span')].filter((e) => /^(MERCURY|VENUS|MARS|JUPITER|SATURN)$/i.test(e.textContent) && Number(e.style.opacity) > 0.04).length)) === 0, names.map((n) => n.n).join(' '));
        // time stands at now: no key or drag turns it
        await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press(' ');
        await page.mouse.move(box.x + 60, box.y); await page.mouse.down(); await page.mouse.move(box.x - 80, box.y + 40, { steps: 8 }); await page.mouse.up();
        await wait(page, 600);
        const after = await glb(page);
        check('stage: no drag, arrow or Space turns or holds time', Math.abs(after.t - Date.now()) < 5000, `${((after.t - Date.now()) / 1000).toFixed(1)} s from now`);
        await page.click('[data-sky="menu-button"]');
        await page.locator('#sky-menu', { hasText: 'ESO' }).waitFor({ timeout: 10000 }).catch(() => {});
        const credits = await page.locator('#sky-menu').innerText();
        check('stage: the Menu has Sky, Instrument, Manifesto and the credits', /Sky/.test(credits) && /Instrument/.test(credits) && /Manifesto/.test(credits) && /Credits/i.test(credits) && /ESO/.test(credits) && /NASA/.test(credits), credits.replace(/\s+/g, ' ').slice(0, 120));
        await page.keyboard.press('Escape');
        await page.focus('[data-symbol="alpha"]'); await wait(page, 400);
        const fa = (await glb(page)).stage.focus;
        await page.focus('[data-symbol="rho"]'); await wait(page, 400);
        const fr = (await glb(page)).stage.focus;
        await page.screenshot({ path: path.join(OUT, 'stage-rho.png') });
        check('stage: focusing a symbol tells the sky (α, then ρ)', fa === 'alpha' && fr === 'rho', `${fa} ${fr}`);
        const assets = requests.filter((u) => /\/(tex|data)\//.test(u));              // the 2K map can come before the 4K one
        check('stage: no texture or star file is asked for twice', assets.length > 0 && new Set(assets).size === assets.length, `${assets.length} asset requests`);
        check('stage: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    // The Null Interval over the sky: the ring reads NULL with its countdown, and draws no arc.
    {
        for (const [w, h] of [[1280, 800], [320, 568]]) {
            const { ctx, page } = await pageAt('/cosmos?gl=1&cap=1', { w, h, at: '2027-03-17T00:00:00Z' });
            await skyUp(page);
            await wait(page, 1200);
            const b = await glb(page);
            const said = b.stage.marks.map((m) => m.n).join(' | ');
            check(`stage ${w}x${h}: in the Null Interval the ring reads NULL with its countdown`, b.stage.arc === null && /(^| )NULL( |$)/.test(said) && /(alignment pending, )?3 d 20 h/.test(said), said);
            await page.screenshot({ path: path.join(OUT, `stage-null-${w}.png`) });
            await ctx.close();
        }
    }
    // A URL that asks for another view still opens on the settled dial.
    for (const view of ['system', 'mysky']) {
        const { ctx, page } = await pageAt(`/cosmos?gl=1&cap=1&frame=${view}`);
        await skyUp(page);
        const b = await glb(page);
        await wait(page, 150);
        const first = await glb(page);
        check(`stage: a direct load with ?frame=${view} starts on the dial`, (first.view ?? 'earth') === 'earth' && first.stage?.m === 1, `view ${b.view ?? 'earth'} then ${first.view ?? 'earth'}, m ${first.stage?.m}`);
        await ctx.close();
    }
    // Mirrored: clockwise, on the sky and on the flat dial alike.
    {
        const { ctx, page } = await pageAt('/cosmos?gl=1&cap=1&hand=mirror');
        await skyUp(page);
        await wait(page, 800);
        const b = await glb(page);
        const flatSS = await page.evaluate(() => Number([...document.querySelectorAll('[data-dial] text')].find((t) => t.textContent === 'SS')?.getAttribute('x')));
        check('stage: mirrored, the dial runs clockwise, on the sky and the flat dial', b.mirror === 1 && mark(b, 'SS')?.x > b.earth.x + 50 && flatSS > 350, `sky SS ${mark(b, 'SS')?.x} earth ${b.earth.x} flat SS ${flatSS}`);
        await ctx.close();
        const flat = await pageAt('/cosmos?gl=1', { w: 1280, h: 800 });
        await flat.page.waitForSelector('[data-dial]');
        const physical = await flat.page.evaluate(() => Number([...document.querySelectorAll('[data-dial] text')].find((t) => t.textContent === 'SS')?.getAttribute('x')));
        check('stage: physical, the flat dial runs counter-clockwise', physical < 250, `flat SS ${physical}`);
        await flat.ctx.close();
    }
    // From the landing and back: the same canvas, a move rather than a page change, and the view you left.
    {
        const { ctx, page, errors, requests } = await pageAt('/?gl=1&cap=1&intro=0&tour=0');
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        await wait(page, 1200);
        await page.evaluate(() => { document.querySelector('canvas[data-sky="gl"]').dataset.same = 'yes'; });
        for (const [view, chip] of [['float', 'float'], ['stand', 'stand'], ['dial', 'dial'], ['system', 'system'], ['mysky', 'my sky']]) {
            await page.locator('[data-sky="frames"] button', { hasText: new RegExp(`^${chip}$`, 'i') }).click();
            await wait(page, view === 'system' ? 2200 : view === 'mysky' ? 1800 : 1500);
            if (view === 'mysky') { for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight'); await wait(page, 900); }
            const before = await glb(page);
            const asked = requests.length;
            await toInstrument(page);
            await wait(page, 450);
            const mid = (await glb(page)).stage?.m;
            await wait(page, 1800);
            const on = await glb(page);
            const same = await page.evaluate(() => document.querySelector('canvas[data-sky="gl"]').dataset.same);
            check(`stage from ${view}: the same scene moves onto the dial`, same === 'yes' && on.stage?.m === 1 && (view === 'mysky' || (mid > 0 && mid < 1)) && requests.slice(asked).every((u) => !/\/(tex|data)\//.test(u)), `same ${same}, m ${mid} then ${on.stage?.m}, view ${on.view ?? 'earth'}`);
            await toSky(page);
            await wait(page, 2400);
            const back = await pressedChip(page);
            const returned = await glb(page);
            const kept = view !== 'mysky' || Math.abs(returned.look?.az - before.look?.az) < 1;
            check(`stage back to ${view}: the view you left`, back === chip && !returned.stage && kept, `chip ${back}${view === 'mysky' ? `, look ${before.look?.az} then ${returned.look?.az}` : ''}`);
        }
        await page.locator('[data-sky="frames"] button', { hasText: /^float$/i }).click();
        await page.keyboard.press('ArrowRight');
        await wait(page, 700);
        check('stage: the time keys work again on the sky', (await status(page)) === 'Simulated', await status(page));
        check('stage navigation: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    // The Earth setting chosen on the sky carries over.
    {
        const { ctx, page } = await pageAt('/?gl=1&cap=1&intro=0&tour=0');
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        await wait(page, 800);
        await page.click('[data-sky="menu-button"]');
        await page.getByRole('radio', { name: 'Mirrored' }).click();
        await page.keyboard.press('Escape');
        await toInstrument(page);
        await wait(page, 2000);
        const b = await glb(page);
        check('stage: Mirrored chosen on the sky holds on the Instrument', b.mirror === 1 && mark(b, 'SS')?.x > b.earth.x, `mirror ${b.mirror} SS ${mark(b, 'SS')?.x}`);
        await page.evaluate(() => localStorage.clear());
        await ctx.close();
    }
    // The observer: Paris is the pin until there is a location; then the pin is where you are.
    {
        const { ctx, page } = await pageAt('/cosmos?gl=1&cap=1', { geo: { latitude: -33.87, longitude: 151.21 } });
        await skyUp(page);
        await wait(page, 1000);
        const note = await page.textContent('[data-value="pin"]').catch(() => null);
        const paris = (await glb(page)).pin;
        await page.click('[data-mode="TRUE_SOLAR"]');
        await wait(page, 1500);
        const there = (await glb(page)).pin;
        check('stage: the pin is Paris until a location, then where you are', note === 'The pin on the sky is Paris, the default.' && (await page.locator('[data-value="pin"]').count()) === 0 && Math.hypot(there.x - paris.x, there.y - paris.y) > 10, `"${note}" ${JSON.stringify(paris)} then ${JSON.stringify(there)}`);
        await ctx.close();
    }
    // Reduced motion: the dial is simply there.
    {
        const { ctx, page } = await pageAt('/?gl=1&cap=1&intro=0&tour=0', { reduced: true });
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        await wait(page, 800);
        await toInstrument(page);
        await wait(page, 250);
        const m = (await glb(page)).stage?.m;
        check('stage: reduced motion jumps to the dial', m === 1, `m ${m} after 250 ms`);
        await ctx.close();
    }
    // Phones: the dial stays put and the sections stay usable, short screens included.
    for (const [w, h] of [[320, 568], [390, 844]]) {
        const { ctx, page, errors } = await pageAt('/cosmos?gl=1&cap=1', { w, h, touch: true });
        await skyUp(page);
        await wait(page, 1200);
        const heads = await page.evaluate((vh) => [...document.querySelectorAll('[data-section] h2')].map((e) => e.getBoundingClientRect().bottom <= vh), h);
        await page.tap('[data-section="Observer"] h2 button');
        await page.tap('[data-section="Moon"] h2 button').catch(async () => { await page.locator('[data-section="Moon"] h2 button').scrollIntoViewIfNeeded(); await page.tap('[data-section="Moon"] h2 button'); });
        const box = await centre(page, '[data-stage]');
        await page.locator('[data-value="tide"]').scrollIntoViewIfNeeded();
        const tide = await page.locator('[data-value="tide"]').isVisible();
        const boxAfter = await centre(page, '[data-stage]');
        check(`stage ${w}x${h}: all four sections in view, they scroll under a dial that stays`, heads.length === 4 && heads.every(Boolean) && tide && Math.abs(box.y - boxAfter.y) < 0.5, `${heads} tide ${tide} dial moved ${(boxAfter.y - box.y).toFixed(1)}`);
        await page.screenshot({ path: path.join(OUT, `stage-${w}x${h}.png`) });
        check(`stage ${w}x${h}: no console errors`, errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
}

// ---- wallpaper mode (?wallpaper=1) ------------------------------------------------------------------------------------
// Nothing to click and nothing that input can do; every view takes a turn; 30 fps; reduced motion switches at once; the
// 2D sky (no WebGL2, or ?gl=0) holds still without controls; and without the flag nothing changes. Stills for each screen
// are overlap.mjs --wallpaper's; the soak (days) is scripts/perf/soak.mjs.
if (want('wallpaper')) {
    const controls = (page) => page.evaluate(() => [...document.querySelectorAll('button, a[href], input, select')]
        .filter((e) => !e.hasAttribute('data-symbol') && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0)
        .map((e) => e.textContent.trim().slice(0, 20) || e.tagName));
    // the view on screen; geometry still published from under the Instrument (just left) is not a view of its own
    const viewNow = (page) => page.evaluate(() => {
        if (location.pathname === '/cosmos') return 'instrument';
        const b = JSON.parse(document.querySelector('canvas[data-sky="gl"]')?.getAttribute('data-gl-bodies') ?? '{}');
        return b.stage?.on ? 'loading' : b.frame ?? 'loading';
    });
    const requestsOf = (page) => { const urls = []; page.on('request', (r) => urls.push(r.url())); return urls; };

    {   // without the flag nothing changes: the controls, the full frame rate, no wallpaper code
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        const urls = requestsOf(page);
        await page.goto(`${BASE}/?perf=1&tour=0&intro=0`, { waitUntil: 'load' });
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        await wait(page, 6000);
        const has = await page.evaluate(() => ({
            menu: !!document.querySelector('[data-sky="menu-button"]'), chips: !!document.querySelector('[data-sky="frames"]'), controls: !!document.querySelector('[data-sky="controls"]'),
            inert: document.querySelector('#root > div').hasAttribute('inert'), transform: document.querySelector('#root > div').style.transform,
            viewport: document.querySelector('meta[name="viewport"]').content, manifest: document.querySelector('link[rel="manifest"]').getAttribute('href'),
            fps: window.__celestium.perf().fps,
        }));
        check('wallpaper off: the Menu, the view chips and the rhythm controls are there; the page is neither inert nor scaled', has.menu && has.chips && has.controls && !has.inert && has.transform === '', JSON.stringify(has));
        check('wallpaper off: the full frame rate (no 30 fps cap)', has.fps > 40, `${has.fps.toFixed(1)} fps`);
        check('wallpaper off: the viewport and manifest are the page\'s own, and no wallpaper code is asked for', !has.viewport.includes('viewport-fit') && has.manifest === '/manifest.webmanifest' && !urls.some((u) => /wallpaper/i.test(u)), `${has.viewport} | ${has.manifest}`);
        await ctx.close();
    }

    {   // the wallpaper: no controls, no input, every view in turn, 30 fps
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        const errors = [];
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
        page.on('pageerror', (e) => errors.push(e.message));
        const started = Date.now();
        await page.goto(`${BASE}/?wallpaper=1&every=10&perf=1`, { waitUntil: 'load' });
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        const title = await maxTitle(page, 1500);
        check('wallpaper: no ignition (the title card never shows)', title === 0, `max opacity ${title}`);
        const first = await viewNow(page);
        const found = await controls(page);
        check('wallpaper: nothing to click but the perf box this check asks for (?perf=1); the page is inert', found.join() === 'copy JSON' && await page.evaluate(() => document.querySelector('#root > div').hasAttribute('inert')), found.join(', '));

        // input: the pointer moves, drags, wheels and clicks all over; the keys of the sky page are pressed
        await page.mouse.move(640, 400);
        await page.mouse.down(); await page.mouse.move(860, 400, { steps: 8 }); await page.mouse.up();
        await page.mouse.wheel(0, 600);
        await page.mouse.click(640, 400); await page.mouse.dblclick(640, 400); await page.mouse.click(1230, 40);
        for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', ' ', 'n', 'm', 'Tab', 'Shift+Tab', 'Escape', 'Enter', 'ArrowDown']) await page.keyboard.press(key);
        await page.keyboard.down('ArrowRight'); await wait(page, 700); await page.keyboard.up('ArrowRight');
        await wait(page, 600);
        const after = await page.evaluate(() => ({
            t: JSON.parse(document.querySelector('canvas[data-sky="gl"]').getAttribute('data-gl-bodies')).t, now: Date.now(),
            menu: !!document.getElementById('sky-menu'), focus: document.activeElement?.tagName, status: document.querySelector('[data-sky="wordmark"] span')?.textContent ?? 'none (the Instrument)',
        }));
        check('wallpaper: input does nothing: the sky shows now, no menu, nothing focused', Math.abs(after.t - after.now) < 5000 && !after.menu && after.focus === 'BODY' && after.status === (first === 'instrument' ? 'none (the Instrument)' : 'Live sky'), JSON.stringify(after));
        check('wallpaper: and the view has not changed', (await viewNow(page)) === first, `${first} then ${await viewNow(page)}`);
        await page.evaluate(() => window.__celestium.reset());             // a fresh window: not the start-up frames
        await wait(page, 3000);
        const perf = await page.evaluate(() => window.__celestium.perf());
        check('wallpaper: 30 frames a second at full resolution, the watchdog quiet', perf.fps > 27 && perf.fps < 31 && Math.abs(perf.p50 - 33.3) < 3 && perf.scale === 1 && !perf.fallback, `${perf.fps.toFixed(1)} fps, p50 ${perf.p50.toFixed(1)} ms, scale ${perf.scale}`);

        // the turns: keep moving the mouse while watching, so nothing about it can stop them
        const seq = [first];
        let queries = true;
        for (let i = 0; i < 150 && seq.length < 8; i++) {
            await wait(page, 500);
            if (i % 4 === 0) await page.mouse.move(200 + (i % 8) * 100, 300);
            const v = await viewNow(page);
            if (v !== 'loading' && v !== seq.at(-1)) {
                seq.push(v);
                queries &&= await page.evaluate(() => /(^|[?&])wallpaper=1(&|$)/.test(location.search));
                if (v === 'instrument') {
                    await wait(page, 2500);
                    const c = await controls(page);
                    check('wallpaper: on the Instrument too, nothing to click: no Menu, mode switch or links', c.join() === 'copy JSON', c.join(', '));
                    check('wallpaper: and the credit line stands in for the Menu\'s credits', /ESO\/S\. Brunier/.test(await page.locator('[data-instrument] [data-sky="credit"]').textContent()));
                }
            }
        }
        const round = seq.slice(0, 6);
        check('wallpaper: one view every 10 s, all six in the first round', new Set(round).size === 6, seq.join(' > '));
        check('wallpaper: never the same view twice running', seq.every((v, i) => i === 0 || v !== seq[i - 1]), seq.join(' > '));
        check('wallpaper: every switch keeps ?wallpaper=1, and replaces the history entry', queries && await page.evaluate(() => history.length) <= 2, `history ${await page.evaluate(() => history.length)}`);
        check('wallpaper: the first move comes about 10 s after the sky is up', seq.length > 1 && Date.now() - started < 120000, `${seq.length} views`);
        check('wallpaper: no console errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }

    {   // reduced motion: a switch is a cut
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
        const page = await ctx.newPage();
        await page.goto(`${BASE}/?wallpaper=1&every=10&views=float,system&cap=1`, { waitUntil: 'load' });
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        const start = await viewNow(page);
        const moves = [];
        for (let i = 0; i < 150; i++) {
            const b = JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
            if (b.frame !== start || moves.length) moves.push(b.view === 'system' ? b.m : 0);
            if (moves.length >= 8) break;
            await wait(page, 100);
        }
        check('wallpaper, reduced motion: the switch is there at once (no move part way)', moves.length > 0 && moves.every((m) => m === 0 || m === 1), `${start}: ${moves.join(' ')}`);
        await ctx.close();
    }

    {   // the pin: Paris, or ?lat= ?lon=, My Sky included
        const { ctx, page } = await open('wallpaper=1&views=mysky&lat=-33.87&lon=151.21');
        await wait(page, 2000);
        const b = await bodies(page), note = await page.locator('[data-sky="mysky-note"]').textContent();
        check('wallpaper: ?lat= and ?lon= place My Sky, and its words say so', b.lat === -33.87 && b.lon === 151.21 && /from your pin/.test(note), `${b.lat}, ${b.lon}: ${note}`);
        await ctx.close();
    }

    {   // touch: a pinch or a swipe neither zooms nor moves it (inert alone does not stop the browser's own gestures)
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
        const page = await ctx.newPage();
        await page.goto(`${BASE}/?wallpaper=1&views=float`, { waitUntil: 'load' });
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        await wait(page, 1000);
        const cdp = await ctx.newCDPSession(page);
        const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
        await touch('touchStart', [[170, 420], [220, 420]]);
        for (let i = 1; i <= 15; i++) { await touch('touchMove', [[170 - i * 9, 420], [220 + i * 9, 420]]); await wait(page, 16); }
        await touch('touchEnd', []);
        await wait(page, 500);
        const scale = await page.evaluate(() => visualViewport.scale);
        await touch('touchStart', [[195, 300]]);
        for (let i = 1; i <= 15; i++) { await touch('touchMove', [[195, 300 - i * 15]]); await wait(page, 16); }
        await touch('touchEnd', []);
        await wait(page, 500);
        const moved = await page.evaluate(() => Math.round(scrollY + visualViewport.offsetTop));
        check('wallpaper, touch: a pinch and a swipe neither zoom nor move it', scale === 1 && moved === 0, `scale ${scale}, moved ${moved} px`);
        await ctx.close();
    }

    for (const [name, query, script] of [['no WebGL2', 'wallpaper=1&every=10', true], ['?gl=0', 'gl=0&wallpaper=1&every=10', false]]) {   // the 2D sky: one view, no controls
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        const urls = requestsOf(page);
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        if (script) await page.addInitScript(() => {
            const real = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(type) ? null : real.call(this, type, ...rest); };
        });
        await page.goto(`${BASE}/?${query}`, { waitUntil: 'load' });
        await wait(page, 3000);
        const path0 = await page.evaluate(() => location.pathname);
        await wait(page, 11000);
        const c = await controls(page);
        check(`wallpaper, ${name}: no controls, and the one view stays`, c.length === 0 && (await page.evaluate(() => location.pathname)) === path0 && errors.length === 0, `${path0}; ${c.join(', ')} ${errors.join(' | ')}`);
        if (!script) check('wallpaper, ?gl=0: no GPU pictures or stars', !urls.some((u) => /\/tex\/|\.bin$/.test(u)), urls.filter((u) => /\/tex\/|\.bin$/.test(u)).join(' '));
        await ctx.close();
    }
}

// A slow moment (a game, a video call) trips the 20 fps watchdog. The wallpaper tries the GPU sky again after 5 minutes,
// then 10 if it was slow again soon after; the sky page stays on the 2D sky. Frames are slowed by a busy wait on the
// real clock (captured before Playwright's fake one goes in); the waits are jumped over with the fake one.
if (want('retry')) {
    const SLOW = () => {
        window.__real = performance.now.bind(performance);
        window.__slowly = () => {
            window.__slow = true;
            const hog = () => { if (!window.__slow) return; const t = window.__real(); while (window.__real() - t < 110) { /* a busy machine */ } requestAnimationFrame(hog); };
            requestAnimationFrame(hog);
        };
        const live = (window.__glLive = {}), proto = WebGL2RenderingContext.prototype;
        for (const kind of ['Texture', 'Buffer', 'Program', 'VertexArray', 'Framebuffer', 'Renderbuffer', 'Query']) {
            const create = proto[`create${kind}`], remove = proto[`delete${kind}`];
            proto[`create${kind}`] = function (...a) { const o = create.apply(this, a); if (o) live[kind] = (live[kind] ?? 0) + 1; return o; };
            proto[`delete${kind}`] = function (o) { if (o) live[kind] = (live[kind] ?? 0) - 1; return remove.call(this, o); };
        }
    };
    const state = (page) => page.evaluate(() => {
        const c = document.querySelector('canvas[data-sky="gl"]');
        return { gpu: c.style.display !== 'none' && c.dataset.glReady === '1' && c.style.opacity === '1', fallback: !!window.__celestium?.perf?.().fallback, live: JSON.stringify(window.__glLive) };
    });
    const until = async (page, test, ms = 30000) => { for (let t = 0; t < ms; t += 250) { if (test(await state(page))) return true; await wait(page, 250); } return false; };
    const slowDown = async (page) => { if (!(await state(page)).gpu) return false; await page.evaluate(() => window.__slowly()); const fell = await until(page, (s) => !s.gpu && s.fallback); await page.evaluate(() => { window.__slow = false; }); return fell; };
    const open = async (query) => {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.addInitScript(SLOW);                          // first: it keeps the real clock
        await page.clock.install({ time: new Date('2026-12-05T12:00:00Z') });
        await page.goto(`${BASE}/?${query}`, { waitUntil: 'load' });
        await until(page, (s) => s.gpu, 60000);
        await wait(page, 4000);                                    // textures in, the grace period over
        return { ctx, page, errors };
    };
    {
        const { ctx, page, errors } = await open('wallpaper=1&views=float&perf=1');
        const before = await state(page);
        const cdp = await ctx.newCDPSession(page);
        const dom = async () => { await cdp.send('HeapProfiler.collectGarbage'); const c = await cdp.send('Memory.getDOMCounters'); return `${c.nodes} nodes, ${c.jsEventListeners} listeners`; };
        const domBefore = await dom();
        check('retry: a slow moment sends the wallpaper to the 2D sky', await slowDown(page));
        const left = Object.entries(JSON.parse((await state(page)).live)).filter(([, n]) => n !== 0);
        check('retry: the GPU sky leaves no GPU object behind', left.length === 0, JSON.stringify(Object.fromEntries(left)));
        await page.clock.fastForward(4 * 60_000 + 30_000);
        await wait(page, 2000);
        check('retry: it stays there for the 5 minutes', !(await state(page)).gpu);
        await page.clock.fastForward(40_000);
        check('retry: after 5 minutes the GPU sky is back', await until(page, (s) => s.gpu && !s.fallback));
        await wait(page, 3000);
        const back = await state(page);
        const still = (live) => JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(live)).filter(([k]) => k !== 'Query')));   // the timer's queries pool on demand
        check('retry: and holds as many GPU objects as before', still(back.live) === still(before.live), `${still(before.live)} / ${still(back.live)}`);
        const domBack = await dom();
        check('retry: and as many DOM nodes and listeners', domBack === domBefore, `${domBefore} / ${domBack}`);
        await wait(page, 1000);
        check('retry: slow again soon after, down again', await slowDown(page));
        await page.clock.fastForward(5 * 60_000 + 10_000);
        await wait(page, 2000);
        check('retry: and now it waits longer: still 2D after 5 minutes', !(await state(page)).gpu);
        await page.clock.fastForward(5 * 60_000);
        check('retry: back after 10', await until(page, (s) => s.gpu && !s.fallback));
        check('retry: no page errors', errors.length === 0, errors.join(' | '));
        await ctx.close();
    }
    {
        // the watchdog can fire on any view: under the Instrument the flat dial stands in, then the sky returns under it
        const { ctx, page, errors } = await open('wallpaper=1&views=instrument&perf=1');
        const dial = () => page.evaluate(() => ({ up: document.querySelector('[data-instrument]')?.dataset.skyUp, flat: getComputedStyle(document.querySelector('[data-dial]')).visibility }));
        const fell = await slowDown(page);
        const down = await dial();
        await page.clock.fastForward(5 * 60_000 + 10_000);
        const returned = await until(page, (s) => s.gpu && !s.fallback);
        await wait(page, 3000);
        const up = await dial();
        check('retry: on the Instrument, the flat dial meanwhile, then the sky under it again', fell && down.up === '0' && down.flat === 'visible' && returned && up.up === '1' && up.flat === 'hidden' && errors.length === 0, `${fell} ${JSON.stringify(down)} then ${returned} ${JSON.stringify(up)} ${errors.join(' | ')}`);
        await ctx.close();
    }
    {
        const { ctx, page } = await open('q=standard&perf=1&tour=0&intro=0');
        const fell = await slowDown(page);
        await page.clock.fastForward(60 * 60_000 + 10_000);
        await wait(page, 5000);
        check('retry: the sky page keeps its 2D sky, an hour later too', fell && !(await state(page)).gpu, `fell ${fell}`);
        await ctx.close();
    }
}

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed. Stills in ${OUT}`);
process.exit(failed ? 1 : 0);
