// Default-mode regression proof: without ?gl the landing must be what main renders. Two servers, one from this
// branch and one from a checkout of main, are driven with a fake clock (Playwright's page.clock), so both
// run the same virtual milliseconds and the 2D canvas must come out pixel for pixel the same. Also proves the
// default route requests no GPU chunk, texture or star file, and shows no GPU canvas or frame chips. The same for the
// old HUD (/cosmos) and Manifesto (/help), which must not request the new pages' chunk either.
//   node scripts/capture/regression.mjs [--branch http://localhost:5199] [--main http://localhost:5198]
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BRANCH = arg('--branch', 'http://localhost:5199');
const MAIN = arg('--main', 'http://localhost:5198');
const SIZES = [[1280, 800], [1920, 1080], [768, 1024], [390, 844], [320, 568], [844, 390]];
const ROUTES = ['', 'cosmos', 'help'];
const RHO = 'header h1 + div > div:last-child';         // ρ in the HUD's God String
const START = new Date('2026-11-27T16:30:00Z');

const browser = await chromium.launch({ channel: 'msedge', headless: true });
let failed = 0;

async function shoot(base, w, h, reduced = false, route = '') {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, ...(reduced ? { reducedMotion: 'reduce' } : {}) });
    const page = await ctx.newPage();
    const requests = [];
    const errors = [];
    page.on('request', (r) => requests.push(r.url()));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    // The HUD uses web fonts: served empty, so both builds fall back to the same system fonts and nothing waits on a
    // network. Its CSS animations (header flicker) run outside the fake clock, so they are stopped in its screenshots.
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.clock.install({ time: START });
    await page.clock.pauseAt(new Date(START.getTime() + 500));   // paused before the page exists: only runFor() moves time
    await page.goto(`${base}/${route}`, { waitUntil: 'load' });
    await page.clock.runFor(route ? 3000 : 1500);        // virtual time: React mounts, the 2D loop draws about 90 frames (the HUD settles longer)
    // The HUD's live ρ digits are caught mid-roll at a slightly different point each run (performance.now() is not
    // exactly repeatable), so that one element is masked in the picture and left out of the text. interact.mjs
    // --only instrument checks its value.
    const png = await page.screenshot(route ? { animations: 'disabled', mask: [page.locator(RHO)] } : {});
    if (route) await page.evaluate((rho) => document.querySelector(rho)?.remove(), RHO);
    const dom = await page.evaluate(() => ({
        text: document.body.innerText.replace(/\s+/g, ' ').trim(),
        gl: !!document.querySelector('[data-sky="gl"]'),
        frames: !!document.querySelector('[data-sky="frames"]'),
        perf: !!document.querySelector('[data-sky="perf"]'),
        canvases: document.querySelectorAll('canvas').length,
    }));
    await ctx.close();
    return { png, dom, requests, errors };
}

const REDUCED = process.argv.includes('--reduced');
// The fake clock is not perfectly repeatable (performance.now() after the same runFor differs by a few ms, so
// anti-aliased edge pixels flip by a few levels even between two runs of main). So the comparison is made on a
// 4x4 box-filtered copy of each screenshot, where that jitter averages away and any real change (a ring, a label,
// a star layer, a colour) does not: the branch passes when no filtered pixel is more than 3 levels (of 255) from main.
const raw = async (png, w, h) => sharp(png).resize(Math.round(w / 4), Math.round(h / 4), { kernel: 'cubic', fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
function compare(x, y) {
    let n = 0, max = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
        const d = Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2]));
        if (d > 3) n++;
        if (d > max) max = d;
    }
    return { n, max };
}
for (const route of ROUTES) {
    for (const [w, h] of SIZES) {
        const a = await shoot(MAIN, w, h, REDUCED, route), a2 = await shoot(MAIN, w, h, REDUCED, route), b = await shoot(BRANCH, w, h, REDUCED, route);
        const [ra, ra2, rb] = await Promise.all([raw(a.png, 2 * w, 2 * h), raw(a2.png, 2 * w, 2 * h), raw(b.png, 2 * w, 2 * h)]);
        const noise = compare(ra, ra2), delta = compare(ra, rb);
        const gpuRequests = b.requests.filter((u) => /\/(tex|data)\//.test(u) && !/\/src\/|@vite|node_modules/.test(u));
        // as many scripts and sheets as main asks for: no lazy chunk, whatever it is called
        const assets = (r) => r.requests.filter((u) => /\/assets\/.*\.(js|css)$/.test(u) && !/workbox-window/.test(u)).length;   // this branch's PWA reload fix
        const newErrors = b.errors.filter((e) => !a.errors.includes(e));     // the old HUD's own messages are main's too
        const pixelsOk = delta.n === 0;
        const ok = pixelsOk && a.dom.text === b.dom.text && !b.dom.gl && !b.dom.frames && !b.dom.perf && b.dom.canvases === a.dom.canvases && gpuRequests.length === 0 && assets(b) === assets(a) && newErrors.length === 0;
        if (!ok) failed++;
        console.log(`${ok ? 'PASS' : 'FAIL'}  /${route} ${w}x${h}@2x  filtered pixels off by more than 3 levels: main vs main ${noise.n} (largest step ${noise.max}), main vs branch ${delta.n} (largest step ${delta.max})  text equal ${a.dom.text === b.dom.text}  GPU canvas ${b.dom.gl}  chips ${b.dom.frames}  canvases ${a.dom.canvases}/${b.dom.canvases}  texture or star requests ${gpuRequests.length}  scripts and sheets ${assets(a)}/${assets(b)}  new console errors ${newErrors.length}`);
    }
}
await browser.close();
console.log(failed ? `\n${failed} FAILED` : '\nDefault /, /cosmos and /help: same DOM text, same canvas count, no lazy chunk, texture or star request, no GPU canvas, and no filtered pixel more than 3 levels from main, at 6 viewports.');
process.exit(failed ? 1 : 0);
