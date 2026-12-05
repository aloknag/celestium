// Programmatic overlap check and composition numbers for the immersive landing. For each viewport, frame
// and time it loads the page (Edge via playwright-core), reads the real DOM text rectangles, the geometry
// the renderer publishes on the GL canvas (view-projection, how much of each ring segment is drawn, label
// boxes, Sun glow) and counts collisions. The Earth keeps one size in every pose, so the ring, tilted and
// rolled by an Earth-fixed camera, can reach the text or the screen edge: the hairline then fades out
// there (skyMask.ts), labels hide and the Sun's glow dims. What is checked is what is left DRAWN:
//   ring / Moon ring segments with visible alpha (digit >= 2 of 9) inside text or within 3 px of the screen
//   edge, drawn label boxes over text or within 12 px of the edge, the Earth over text or within 12 px of the
//   edge, and the Sun's glow over text (reported with the dimming the renderer applied).
// It also checks the model the framing is built on (src/lib/skyOverlayModel.ts) against the DOM: every text
// rectangle must sit inside a modelled one, so a CSS change in the overlay shows up here. My Sky has no Earth or Moon ring;
// its compass names and line of words are checked with the rest, and a planet under the horizon needs no marker. System has no
// Moon ring; its orbits stay inside the ring, its planets' names (the Earth's too) and words are checked with the rest.
// The Instrument and the Manifesto (frame "instrument") are DOM and SVG: no two pieces of text may sit on each other,
// no words on the dial's Moon or true Sun, nothing past the sides; the dial's moving labels are walked through a year.
// The flat dial is checked with WebGL off; then the scene under the layer: its ring, names and marks must keep off the
// layer's text, and its names off each other.
//
// From celestium-spa/, with the dev server or a preview running:
//   node scripts/capture/overlap.mjs [--base http://localhost:5199] [--only 1280x800] [--frames float,stand,dial,mysky,system,instrument] [--quick] [--approach-only]
// Output: docs/capture/t4b/overlap.json (gitignored) and a summary on stdout. Exit code 1 if anything overlaps.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const ONLY = arg('--only', null);
const ASKED = arg('--frames', 'float,stand,dial,mysky,system,instrument').split(',');
const FRAMES = ASKED.filter((f) => f !== 'instrument');
const QUICK = process.argv.includes('--quick');
const APPROACH_ONLY = process.argv.includes('--approach-only');       // only the planet names in motion at the end, not the 14 frames of each viewport
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'capture', 't4b');
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [[320, 568], [390, 844], [768, 1024], [1280, 800], [1366, 768], [1920, 1080], [844, 390]]
    .filter(([w, h]) => !APPROACH_ONLY && (!ONLY || ONLY === `${w}x${h}`));
const SEASONS = [['mar20', '2027-03-20T12:00:00Z'], ['jun21', '2027-06-21T12:00:00Z'], ['sep22', '2027-09-22T12:00:00Z'], ['dec21', '2027-12-21T12:00:00Z']];
const DAY = '2027-01-06';                                  // Stand and Dial: the user's day, Paris, every 4 h plus local noon
const HOURS = QUICK ? [0, 12] : [0, 4, 8, 11, 12, 16, 20];
// My Sky: night, twilight, day, a summer night, a southern pin, and one view turned up and to the right: [tag, time, query, keys]
const SKY = [['night', `${DAY}T19:00:00Z`], ['twilight', `${DAY}T16:30:00Z`], ['day', `${DAY}T11:00:00Z`], ['summer', '2027-08-05T21:30:00Z'],
    ['sydney', '2027-01-15T11:00:00Z', '&lat=-33.87&lon=151.21'], ['turned', `${DAY}T11:00:00Z`, '', [...Array(5).fill('Shift+ArrowRight'), ...Array(3).fill('Shift+ArrowUp')]]];
// System: [tag, time, query, keys, planet to tap for its sight line]: now, a line drawn, Mars at opposition, top-down, very oblique
const SYSTEM = [['now', `${DAY}T19:00:00Z`], ['sight', `${DAY}T11:00:00Z`, '', [], 'Jupiter'], ['retro', '2027-02-19T16:00:00Z', '', [], 'Mars'],
    ['top', '2027-06-21T12:00:00Z', '&pitch=90', [], 'Saturn'], ['low', '2027-12-21T12:00:00Z', '&pitch=22'], ['aug', '2027-08-05T21:30:00Z', '', [], 'Venus']];
const times = (frame) => frame === 'system' ? SYSTEM : frame === 'mysky' ? SKY : frame === 'float' ? SEASONS : frame === 'dial' ? [['d11', `${DAY}T11:00:00Z`], ['d18', `${DAY}T18:00:00Z`]]
    : HOURS.map((h) => [`h${String(h).padStart(2, '0')}`, `${DAY}T${String(h).padStart(2, '0')}:00:00Z`]);

const PAD = 2;
const overBox = (a, b) => a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
const touching = (ls) => ls.flatMap((l, i) => ls.slice(i + 1).filter((m) => overBox(l, m)).map((m) => [l.n, m.n]));
const hit = (x, y, rs, m = 0) => rs.some((r) => x >= r.x0 - m && x <= r.x1 + m && y >= r.y0 - m && y <= r.y1 + m);
const boxHit = (b, rs) => rs.some((r) => b.x - b.w / 2 - PAD < r.x1 && b.x + b.w / 2 + PAD > r.x0 && b.y - b.h / 2 - PAD < r.y1 && b.y + b.h / 2 + PAD > r.y0);
const discHit = (x, y, rad, rs) => rs.some((r) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1)) < rad);
const proj = (vp, p, w, h) => {
    const c = [0, 1, 2, 3].map((i) => vp[i] * p[0] + vp[4 + i] * p[1] + vp[8 + i] * p[2] + vp[12 + i]);
    return [((c[0] / c[3] + 1) / 2) * w, ((1 - c[1] / c[3]) / 2) * h];
};
const circle = (vp, r, w, h, n = 720) => Array.from({ length: n }, (_, i) => proj(vp, [r * Math.cos(((i + 0.5) / n) * 2 * Math.PI), r * Math.sin(((i + 0.5) / n) * 2 * Math.PI), 0], w, h));   // segment midpoints, like the renderer

// Text rectangles as the eye sees them: line boxes of every text node inside the overlay blocks, and buttons.
const DOM_RECTS = () => {
    const out = [];
    for (const el of document.querySelectorAll('[data-sky="wordmark"], [data-sky="readout"], [data-sky="menu"], [data-sky="sentence"], [data-sky="controls"], [data-sky="frames"], [data-sky="mysky-note"]')) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) out.push({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, block: el.dataset.sky });
        }
        for (const b of el.querySelectorAll('button')) {
            const r = b.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) out.push({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, block: el.dataset.sky });
        }
    }
    return out;
};

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const results = [];
const problems = [];
let instrumentChecked = 0;
const numbers = [];

for (const [w, h] of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    for (const frame of FRAMES) {
        for (const [tag, iso, query = '', keys = [], tapped] of times(frame)) {
            const page = await ctx.newPage();
            const errors = [];
            page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
            page.on('pageerror', (e) => errors.push(e.message));
            await page.goto(`${BASE}/?gl=1&cap=1&frame=${frame}&t=${iso}${query}`, { waitUntil: 'load' });
            await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 40000 });
            await page.waitForTimeout(2300);                            // dip + fade + a few published frames
            for (const k of keys) await page.keyboard.press(k);
            if (keys.length) await page.waitForTimeout(1200);
            if (tapped) {
                const p = JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies')).planets.find((q) => q.n === tapped);
                await page.mouse.click(p.x, p.y);
                await page.waitForTimeout(900);
            }
            const raw = await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies');
            const rects = await page.evaluate(DOM_RECTS);
            await page.close();
            console.error(`  ${w}x${h} ${frame} ${tag} ${new Date().toISOString().slice(11, 19)}`);
            if (!raw) { problems.push({ w, h, frame, tag, what: 'no published geometry' }); continue; }
            const b = JSON.parse(raw);
            const sky = b.view === 'mysky', away = sky || b.view === 'system';
            const ring = circle(b.vp, b.ring.R, w, h, 360), moonRing = away ? [] : circle(b.vp, b.ring.moonR, w, h, 180);
            const drawn = (digits, i) => Number(digits[i]) >= 2;                  // alpha of 0.2 or more
            const nearEdge = (x, y, m) => x < m || y < m || x > w - m || y > h - m;
            const found = {
                ringInText: ring.filter((p, i) => drawn(b.ringVis, i) && hit(p[0], p[1], rects, PAD)).length,
                moonRingInText: moonRing.filter((p, i) => drawn(b.moonVis, i) && hit(p[0], p[1], rects, PAD)).length,
                ringAtEdge: ring.filter((p, i) => drawn(b.ringVis, i) && nearEdge(p[0], p[1], 3)).length,
                ringFadedByMask: ring.filter((p, i) => Number(b.ringVis[i]) < 9 && p[0] >= 0 && p[0] <= w && p[1] >= 0 && p[1] <= h).length,
                planetsOverText: (b.planets ?? []).filter((p) => p.g >= 0.3 && hit(p.x, p.y, rects, PAD)).length,          // a planet disc with real light on it, over text
                planetsAtEdge: (b.planets ?? []).filter((p) => p.g >= 0.3 && nearEdge(p.x, p.y, 3)).length,
                planetNames: (b.planets ?? []).length === 5 && ['MERCURY', 'VENUS', 'MARS', 'JUPITER', 'SATURN'].every((n) => b.labels.some((l) => l.n === n)) ? 5 : 0,   // their names are in the label list the two checks below read
                labelsOverLabels: touching(b.labels.filter((l) => l.v)).length,                                           // any two names drawn on each other, the Moon's and the Sun's sector's included
                markersMissing: (b.planets ?? []).filter((p) => !(sky && p.alt <= 0) && (p.x < 0 || p.x > w || p.y < 0 || p.y > h) && !b.labels.some((l) => l.n === p.n.toUpperCase() && l.v)).length,   // a planet beyond the screen with no marker at its edge
                labelsOverText: b.labels.filter((l) => l.v && boxHit(l, rects)).length,
                labelsAtEdge: b.labels.filter((l) => l.v && nearEdge(l.x - l.w / 2, l.y - l.h / 2, 12 - 0.5) || l.v && nearEdge(l.x + l.w / 2, l.y + l.h / 2, 12 - 0.5)).length,
                earthOverText: !sky && (discHit(b.earth.x, b.earth.y, b.earth.r, rects) || b.earth.x - b.earth.r < 12 || b.earth.y - b.earth.r < 12 || b.earth.x + b.earth.r > w - 12 || b.earth.y + b.earth.r > h - 12) ? 1 : 0,
                sunGlowOverText: !(sky && b.sun.alt <= 0) && discHit(b.sun.x, b.sun.y, b.sun.glow, rects) ? 1 : 0,
                sunDim: b.sun.dim,
                labelsHidden: b.labels.filter((l) => !l.v).map((l) => l.n),
                errors: [...errors, ...((b.view ?? 'earth') === (frame === 'mysky' || frame === 'system' ? frame : 'earth') ? [] : [`in the ${b.view ?? 'Earth'} view, asked for ${frame}`])],
            };
            // model drift: a DOM text rectangle that no modelled rectangle contains (2 px of slack)
            found.modelDrift = rects.filter((r) => !b.rects.some((m) => r.x0 >= m.x0 - 2 && r.y0 >= m.y0 - 2 && r.x1 <= m.x1 + 2 && r.y1 <= m.y1 + 2))
                .map((r) => `${r.block} ${Math.round(r.x0)},${Math.round(r.y0)},${Math.round(r.x1)},${Math.round(r.y1)}`);
            const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
            const mx = moonRing.map((p) => p[0]);
            const ringSpan = Math.max(...xs) - Math.min(...xs);
            const row = { w, h, frame, tag, iso, ...found, heading: b.heading, pitch: b.pitch, swing: b.swing,
                ringSpanPx: Math.round(ringSpan), ringSpanPct: +((100 * ringSpan) / w).toFixed(1),
                ...(away ? {} : { earthDiamPx: Math.round(2 * b.earth.r), earthDiamPctW: +((100 * 2 * b.earth.r) / w).toFixed(1), earthDiamPctH: +((100 * 2 * b.earth.r) / h).toFixed(1),
                    moonRingSemiPx: Math.round((Math.max(...mx) - Math.min(...mx)) / 2), moonRingSemiPctHalfW: +((100 * (Math.max(...mx) - Math.min(...mx))) / w).toFixed(1), earthR: b.earth.r }),
                ringTop: Math.round(Math.min(...ys)), ringBottom: Math.round(Math.max(...ys)), ringFadedByMask: found.ringFadedByMask,
                textRects: rects.length };
            results.push(row);
            const bad = found.ringInText + found.moonRingInText + found.ringAtEdge + found.planetsOverText + found.planetsAtEdge + (found.planetNames === 5 ? 0 : 1) + found.labelsOverLabels + found.markersMissing + found.labelsOverText + found.labelsAtEdge + found.earthOverText + found.errors.length + found.modelDrift.length;
            if (bad > 0 || found.sunGlowOverText) problems.push({ w, h, frame, tag, ringInText: found.ringInText, moonRingInText: found.moonRingInText, ringOff: found.ringAtEdge, planetsOverText: found.planetsOverText, planetsAtEdge: found.planetsAtEdge, planetNames: found.planetNames, labelsOverLabels: found.labelsOverLabels, markersMissing: found.markersMissing, labelsOverText: found.labelsOverText, labelsAtEdge: found.labelsAtEdge, earthOverText: found.earthOverText, modelDrift: found.modelDrift, sunGlowOverText: found.sunGlowOverText, sunDim: found.sunDim, errors: found.errors });
            if (frame === 'float' && tag === SEASONS[0][0]) numbers.push(row);
        }
    }
    await ctx.close();
}
// ---- planet names against each other, in motion ---------------------------------------------------------------------------------------
// Mars and Jupiter come together and draw apart again between February and May 2027 (they are 5 to 10 degrees apart then, close enough
// for their names to meet). Run through it at the YEAR rate and read the geometry every 100 ms: when two names overlap, only one may be
// drawn (opacity above 0.04), never both, so no name shows through another while it fades. On a phone the same run puts Mars and Jupiter
// past the left edge, where their markers have to stay apart.
const APPROACH = FRAMES.length ? [[1280, 800], [390, 844]].filter(([w, h]) => !ONLY || ONLY === `${w}x${h}`) : [];
const approachRows = [];
for (const [w, h] of APPROACH) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/?gl=1&cap=1&intro=0&tour=0&t=2027-02-20T00:00:00Z`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 40000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => [...document.querySelectorAll('[data-sky="controls"] button')].find((b) => b.textContent.includes('YEAR')).click());   // a phone hides the chips, the button is still there
    const NAMES = ['MERCURY', 'VENUS', 'MARS', 'JUPITER', 'SATURN'];
    let samples = 0, met = 0, ghosts = 0, shownTwice = 0, last = 0;
    const worst = [];
    for (let i = 0; i < 400 && last < Date.parse('2027-05-10T00:00:00Z'); i++) {
        const b = JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
        if (b.t === last) { await page.waitForTimeout(40); continue; }
        last = b.t; samples++;
        const planets = b.labels.filter((l) => NAMES.includes(l.n));
        const others = b.labels.filter((l) => l.v && !NAMES.includes(l.n));
        planets.forEach((l, k) => planets.slice(k + 1).forEach((m) => {
            if (!overBox(l, m)) return;
            met++;
            if ((l.o ?? 0) > 0.04 && (m.o ?? 0) > 0.04) { ghosts++; if (worst.length < 4) worst.push(`${l.n} ${l.o} over ${m.n} ${m.o} at ${new Date(b.t).toISOString().slice(0, 10)}`); }
        }));
        for (const l of planets.filter((q) => (q.o ?? 0) > 0.04)) for (const m of others) if (overBox(l, m)) { ghosts++; if (worst.length < 4) worst.push(`${l.n} ${l.o} over ${m.n} at ${new Date(b.t).toISOString().slice(0, 10)}`); }
        const shown = b.labels.filter((l) => l.v);
        shownTwice += touching(shown).length;
        await page.waitForTimeout(60);
    }
    console.error(`  approach ${w}x${h}: ${samples} samples, names met ${met} times, ghosts ${ghosts}, overlapping targets ${shownTwice}`);
    if (ghosts + shownTwice + errors.length > 0 || samples < 30) problems.push({ w, h, frame: 'approach', tag: 'mars-jupiter', ghosts, overlappingNames: shownTwice, samples, worst, errors });
    approachRows.push({ w, h, samples, namesMet: met, ghosts, overlappingNames: shownTwice });
    await ctx.close();
}
// ---- the Instrument and the Manifesto (Wave E) --------------------------------------------------------------------------------------
const INSTRUMENT_CLASHES = () => {
    // what is left of a box once every scrolling or clipping ancestor has had its say
    const shown = (el, r) => {
        let { left, top, right, bottom } = r;
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            if (!/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowY)) continue;
            const c = p.getBoundingClientRect();
            left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
        }
        return right - left > 0.5 && bottom - top > 0.5 ? { left, top, right, bottom } : null;
    };
    const root = document.querySelector('[data-instrument], [data-manifesto]');
    const boxes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!n.textContent.trim() || el.closest('.sr-only, title, [hidden]') || getComputedStyle(el).visibility === 'hidden') continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const raw of range.getClientRects()) {
            const r = shown(el, raw);
            if (r) boxes.push({ r, el: el.closest('text, button, p, li, dt, dd, h1, h2, a, label') ?? el, say: n.textContent.trim().slice(0, 24) });
        }
    }
    for (const [selector, say] of [['[data-dial] circle[r="36"]', 'the Moon'], ['[data-true-sun] circle[r="7"]', 'the true Sun']]) {
        const el = document.querySelector(selector);
        if (el && getComputedStyle(el).visibility !== 'hidden') boxes.push({ r: el.getBoundingClientRect(), el, say });
    }
    const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const clashes = boxes.flatMap((a, i) => boxes.slice(i + 1)
        .filter((b) => a.el !== b.el && !a.el.contains(b.el) && !b.el.contains(a.el) && over(a.r, b.r))
        .map((b) => `${a.say} / ${b.say}`));
    const off = boxes.filter((b) => b.r.left < -0.5 || b.r.right > window.innerWidth + 0.5).map((b) => b.say);
    return { clashes: [...new Set(clashes)], off: [...new Set(off)], boxes: boxes.length, text: boxes.map((b) => ({ x0: b.r.left, y0: b.r.top, x1: b.r.right, y1: b.r.bottom })) };
};
if (ASKED.includes('instrument') && !APPROACH_ONLY) {
    const year = Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(2026, 11, 4) + i * 15.25 * 86400e3).toISOString());
    const few = ['2026-12-04T14:00:00Z', '2027-03-17T00:00:00Z', '2027-09-22T09:00:00Z'];      // late year, Null Interval, autumn
    let checked = 0;
    for (const [w, h] of VIEWPORTS) {
        const sweep = (w === 1280 && h === 800) || (w === 390 && h === 844);                    // the dial's two label sizes
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, timezoneId: 'Europe/Paris' });
        const page = await ctx.newPage();
        const errors = [];
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
        page.on('pageerror', (e) => errors.push(e.message));
        await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
        await page.addInitScript(() => {                                                            // the flat dial: no WebGL
            const real = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(type) ? null : real.call(this, type, ...rest); };
        });
        for (const [path_, iso] of [...(sweep ? [...few, ...year] : few).map((t) => ['cosmos', t]), ['help', few[0]]]) {
            await page.clock.setFixedTime(new Date(iso));
            await page.goto(`${BASE}/${path_}?gl=1`, { waitUntil: 'load' });
            await page.waitForSelector(path_ === 'cosmos' ? '[data-dial]' : '[data-manifesto]');
            for (const b of await page.$$('[data-section] h2 button')) await b.click();         // phones: with every section open
            await page.waitForTimeout(1700);                                                       // the ignition has finished
            const { text: _, ...found } = await page.evaluate(INSTRUMENT_CLASHES);
            checked++;
            if (found.clashes.length || found.off.length || errors.length || found.boxes < 5) problems.push({ w, h, frame: 'instrument', tag: `${path_} ${iso.slice(0, 10)}`, ...found, errors: errors.splice(0), ringInText: found.clashes.length });
        }
        console.error(`  ${w}x${h} instrument`);
        await ctx.close();
    }
    console.error(`  instrument: ${checked} flat pages checked`);

    // the scene under the layer
    const dates = ['2026-12-04T14:00:00Z', '2027-03-17T00:00:00Z', '2027-09-22T09:00:00Z'];
    const solstices = ['2027-01-03T12:00:00Z', '2027-03-26T12:00:00Z', '2027-06-21T12:00:00Z', '2027-09-26T12:00:00Z', '2027-12-23T12:00:00Z'];   // the Sun by VE SS AE WS
    for (const [w, h] of VIEWPORTS) {
        const sweep = (w === 1280 && h === 800) || (w === 390 && h === 844);
        for (const iso of sweep ? [...dates, ...solstices] : dates) {
            const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, timezoneId: 'Europe/Paris' });
            const page = await ctx.newPage();
            const errors = [];
            page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
            page.on('pageerror', (e) => errors.push(e.message));
            await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
            await page.clock.setFixedTime(new Date(iso));
            await page.goto(`${BASE}/cosmos?gl=1&cap=1`, { waitUntil: 'load' });
            await page.waitForSelector('[data-instrument][data-sky-up="1"]', { timeout: 60000 });
            await page.waitForTimeout(2200);
            const { text, ...found } = await page.evaluate(INSTRUMENT_CLASHES);
            const raw = await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies');
            const b = JSON.parse(raw);
            const ring = circle(b.vp, b.ring.R, w, h, 360);
            const words = [...b.labels.filter((l) => l.v).map((l) => ({ ...l, n: l.n })), ...(b.stage?.marks ?? [])];
            const scene = {
                ringInText: ring.filter((p_, i) => Number(b.ringVis[i]) >= 2 && hit(p_[0], p_[1], text, PAD)).length,
                labelsOverText: words.filter((l) => boxHit(l, text)).length,
                labelsOverLabels: touching(words).map((p_) => p_.join(' / ')),
                marksMissing: ['VE', 'SS', 'AE', 'WS'].filter((n) => !b.stage?.marks.some((m) => m.n === n)),
            };
            checked++;
            const bad = scene.ringInText + scene.labelsOverText + scene.labelsOverLabels.length + scene.marksMissing.length + found.clashes.length + found.off.length + errors.length;
            if (bad || b.stage?.m !== 1) problems.push({ w, h, frame: 'instrument', tag: `scene ${iso.slice(0, 10)}`, ...scene, ...found, m: b.stage?.m, errors, ringInText: scene.ringInText || found.clashes.length });
            await ctx.close();
        }
        console.error(`  ${w}x${h} instrument scene`);
    }
    instrumentChecked = checked;
}
await browser.close();

writeFileSync(path.join(OUT, ONLY ? `overlap-${ONLY}.json` : 'overlap.json'), JSON.stringify({ generated: new Date().toISOString(), results, approach: approachRows, problems }, null, 1));
console.log('\nComposition (Float, default pose):');
console.log('viewport     ring span        Earth diameter       Moon ring (full span)  ring top..bottom');
for (const n of numbers) {
    console.log(`${String(n.w).padStart(4)}x${String(n.h).padEnd(5)} ${String(n.ringSpanPx).padStart(5)} px ${String(n.ringSpanPct).padStart(5)}%   ${String(n.earthDiamPx).padStart(4)} px ${String(n.earthDiamPctW).padStart(5)}% w ${String(n.earthDiamPctH).padStart(5)}% h   ${String(n.moonRingSemiPx).padStart(4)} px semi (${n.moonRingSemiPctHalfW}% of w)   ${n.ringTop}..${n.ringBottom}`);
}
const dims = problems.filter((p) => p.sunGlowOverText && !p.ringInText && !p.moonRingInText && !p.ringOff && !p.planetsOverText && !p.planetsAtEdge && p.planetNames === 5 && !p.labelsOverLabels && !p.markersMissing && !p.labelsOverText && !p.labelsAtEdge && !p.earthOverText && !p.errors.length && !p.modelDrift.length);
const hard = problems.filter((p) => !dims.includes(p));
console.log(`\n${results.length} frames and ${instrumentChecked} Instrument pages checked. Hard overlaps (ring, labels, Earth, errors): ${hard.length}. Sun glow over text: ${dims.length + hard.filter((p) => p.sunGlowOverText).length} (renderer dims it; min dim ${Math.min(...results.map((r) => r.sunDim)).toFixed(2)}).`);
for (const p of hard) console.log('  OVERLAP', JSON.stringify(p));
for (const p of dims.slice(0, 40)) console.log('  glow   ', `${p.w}x${p.h} ${p.frame} ${p.tag} dim ${p.sunDim}`);
process.exit(hard.length ? 1 : 0);
