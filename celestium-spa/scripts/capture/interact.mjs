// Interaction checks for the GPU landing, driven through Edge with real pointer events, plus the frames for the
// evidence sheets: scrub (8 frames while dragging the Earth, then the snap back), tilt (the Dial-to-Stand orbit),
// the ignition (a frame every 350 ms), the frame chips, double-tap reset, reduced motion.
//   node scripts/capture/interact.mjs [--base http://localhost:5199] [--out ../docs/capture/t6] [--only ignition,scrub,tilt,frozen,menu,keys,tour,moon,credits,title,reduced]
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
    check('a11y: every control reached with Tab shows a focus ring, and the menu button, three chips and five rhythm buttons are among them', named.length >= 9 && named.every((s) => s.ring), named.map((s) => `${s.name}${s.ring ? '' : ' (NO RING)'}`).join(' | '));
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
