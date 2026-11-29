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
// rectangle must sit inside a modelled one, so a CSS change in the overlay shows up here.
//
// From celestium-spa/, with the dev server or a preview running:
//   node scripts/capture/overlap.mjs [--base http://localhost:5199] [--only 1280x800] [--frames float,stand,dial] [--quick]
// Output: docs/capture/t4b/overlap.json (gitignored) and a summary on stdout. Exit code 1 if anything overlaps.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const ONLY = arg('--only', null);
const FRAMES = arg('--frames', 'float,stand,dial').split(',');
const QUICK = process.argv.includes('--quick');
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'capture', 't4b');
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [[320, 568], [390, 844], [768, 1024], [1280, 800], [1366, 768], [1920, 1080], [844, 390]]
    .filter(([w, h]) => !ONLY || ONLY === `${w}x${h}`);
const SEASONS = [['mar20', '2027-03-20T12:00:00Z'], ['jun21', '2027-06-21T12:00:00Z'], ['sep22', '2027-09-22T12:00:00Z'], ['dec21', '2027-12-21T12:00:00Z']];
const DAY = '2027-01-06';                                  // Stand and Dial: the user's day, Paris, every 4 h plus local noon
const HOURS = QUICK ? [0, 12] : [0, 4, 8, 11, 12, 16, 20];
const times = (frame) => frame === 'float' ? SEASONS : frame === 'dial' ? [['d11', `${DAY}T11:00:00Z`], ['d18', `${DAY}T18:00:00Z`]]
    : HOURS.map((h) => [`h${String(h).padStart(2, '0')}`, `${DAY}T${String(h).padStart(2, '0')}:00:00Z`]);

const PAD = 2;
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
    for (const el of document.querySelectorAll('[data-sky="wordmark"], [data-sky="readout"], [data-sky="menu"], [data-sky="sentence"], [data-sky="controls"], [data-sky="frames"]')) {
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
const numbers = [];

for (const [w, h] of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    for (const frame of FRAMES) {
        for (const [tag, iso] of times(frame)) {
            const page = await ctx.newPage();
            const errors = [];
            page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
            page.on('pageerror', (e) => errors.push(e.message));
            await page.goto(`${BASE}/?gl=1&cap=1&frame=${frame}&t=${iso}`, { waitUntil: 'load' });
            await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 40000 });
            await page.waitForTimeout(2300);                            // dip + fade + a few published frames
            const raw = await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies');
            const rects = await page.evaluate(DOM_RECTS);
            await page.close();
            console.error(`  ${w}x${h} ${frame} ${tag} ${new Date().toISOString().slice(11, 19)}`);
            if (!raw) { problems.push({ w, h, frame, tag, what: 'no published geometry' }); continue; }
            const b = JSON.parse(raw);
            const ring = circle(b.vp, b.ring.R, w, h, 360), moonRing = circle(b.vp, b.ring.moonR, w, h, 180);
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
                labelsOverText: b.labels.filter((l) => l.v && boxHit(l, rects)).length,
                labelsAtEdge: b.labels.filter((l) => l.v && nearEdge(l.x - l.w / 2, l.y - l.h / 2, 12 - 0.5) || l.v && nearEdge(l.x + l.w / 2, l.y + l.h / 2, 12 - 0.5)).length,
                earthOverText: discHit(b.earth.x, b.earth.y, b.earth.r, rects) || b.earth.x - b.earth.r < 12 || b.earth.y - b.earth.r < 12 || b.earth.x + b.earth.r > w - 12 || b.earth.y + b.earth.r > h - 12 ? 1 : 0,
                sunGlowOverText: discHit(b.sun.x, b.sun.y, b.sun.glow, rects) ? 1 : 0,
                sunDim: b.sun.dim,
                labelsHidden: b.labels.filter((l) => !l.v).map((l) => l.n),
                errors,
            };
            // model drift: a DOM text rectangle that no modelled rectangle contains (2 px of slack)
            found.modelDrift = rects.filter((r) => !b.rects.some((m) => r.x0 >= m.x0 - 2 && r.y0 >= m.y0 - 2 && r.x1 <= m.x1 + 2 && r.y1 <= m.y1 + 2))
                .map((r) => `${r.block} ${Math.round(r.x0)},${Math.round(r.y0)},${Math.round(r.x1)},${Math.round(r.y1)}`);
            const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
            const mx = moonRing.map((p) => p[0]);
            const ringSpan = Math.max(...xs) - Math.min(...xs);
            const row = { w, h, frame, tag, iso, ...found, heading: b.heading, pitch: b.pitch, swing: b.swing,
                ringSpanPx: Math.round(ringSpan), ringSpanPct: +((100 * ringSpan) / w).toFixed(1),
                earthDiamPx: Math.round(2 * b.earth.r), earthDiamPctW: +((100 * 2 * b.earth.r) / w).toFixed(1), earthDiamPctH: +((100 * 2 * b.earth.r) / h).toFixed(1),
                moonRingSemiPx: Math.round((Math.max(...mx) - Math.min(...mx)) / 2), moonRingSemiPctHalfW: +((100 * (Math.max(...mx) - Math.min(...mx))) / w).toFixed(1),
                ringTop: Math.round(Math.min(...ys)), ringBottom: Math.round(Math.max(...ys)), ringFadedByMask: found.ringFadedByMask, earthR: b.earth.r,
                textRects: rects.length };
            results.push(row);
            const bad = found.ringInText + found.moonRingInText + found.ringAtEdge + found.planetsOverText + found.planetsAtEdge + (found.planetNames === 5 ? 0 : 1) + found.labelsOverText + found.labelsAtEdge + found.earthOverText + found.errors.length + found.modelDrift.length;
            if (bad > 0 || found.sunGlowOverText) problems.push({ w, h, frame, tag, ringInText: found.ringInText, moonRingInText: found.moonRingInText, ringOff: found.ringAtEdge, planetsOverText: found.planetsOverText, planetsAtEdge: found.planetsAtEdge, planetNames: found.planetNames, labelsOverText: found.labelsOverText, labelsAtEdge: found.labelsAtEdge, earthOverText: found.earthOverText, modelDrift: found.modelDrift, sunGlowOverText: found.sunGlowOverText, sunDim: found.sunDim, errors: found.errors });
            if (frame === 'float' && tag === SEASONS[0][0]) numbers.push(row);
        }
    }
    await ctx.close();
}
await browser.close();

writeFileSync(path.join(OUT, ONLY ? `overlap-${ONLY}.json` : 'overlap.json'), JSON.stringify({ generated: new Date().toISOString(), results, problems }, null, 1));
console.log('\nComposition (Float, default pose):');
console.log('viewport     ring span        Earth diameter       Moon ring (full span)  ring top..bottom');
for (const n of numbers) {
    console.log(`${String(n.w).padStart(4)}x${String(n.h).padEnd(5)} ${String(n.ringSpanPx).padStart(5)} px ${String(n.ringSpanPct).padStart(5)}%   ${String(n.earthDiamPx).padStart(4)} px ${String(n.earthDiamPctW).padStart(5)}% w ${String(n.earthDiamPctH).padStart(5)}% h   ${String(n.moonRingSemiPx).padStart(4)} px semi (${n.moonRingSemiPctHalfW}% of w)   ${n.ringTop}..${n.ringBottom}`);
}
const dims = problems.filter((p) => p.sunGlowOverText && !p.ringInText && !p.moonRingInText && !p.ringOff && !p.planetsOverText && !p.planetsAtEdge && p.planetNames === 5 && !p.labelsOverText && !p.labelsAtEdge && !p.earthOverText && !p.errors.length && !p.modelDrift.length);
const hard = problems.filter((p) => !dims.includes(p));
console.log(`\n${results.length} frames checked. Hard overlaps (ring, labels, Earth, errors): ${hard.length}. Sun glow over text: ${dims.length + hard.filter((p) => p.sunGlowOverText).length} (renderer dims it; min dim ${Math.min(...results.map((r) => r.sunDim)).toFixed(2)}).`);
for (const p of hard) console.log('  OVERLAP', JSON.stringify(p));
for (const p of dims.slice(0, 40)) console.log('  glow   ', `${p.w}x${p.h} ${p.frame} ${p.tag} dim ${p.sunDim}`);
process.exit(hard.length ? 1 : 0);
