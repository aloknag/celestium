// This branch against a build of main: for a visitor without ?wallpaper=1 nothing may change. Two preview servers; each
// address is loaded twice from main and once from the branch at the same instant (the clock held) with reduced motion, so
// the sky stands still, and compared: the visible words and elements, the canvases, how many scripts and sheets are asked
// for (their names may differ), which textures and stars, no new console error, nothing of the wallpaper's, and pixels no
// further from main than main is from itself. 4K textures are answered 404 on both (a build of a commit has none),
// service workers are blocked and web fonts served empty. A case that differs is run once more before it fails.
//   main:     node scripts/pwa/repro.mjs build origin/main <dir> main ; npx vite preview --outDir <dir> --port 5198
//   branch:   npm run build ; npx vite preview --port 5199
//   node scripts/capture/regression.mjs [--branch http://localhost:5199] [--main http://localhost:5198]
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BRANCH = arg('--branch', 'http://localhost:5199');
const MAIN = arg('--main', 'http://localhost:5198');
const SIZES = [[1280, 800], [1920, 1080], [768, 1024], [390, 844], [320, 568], [844, 390]];
const PAGES = [                                           // each address, and what says it is up
    ['/', 'canvas[data-gl-ready="1"]'], ['/cosmos', '[data-instrument][data-sky-up="1"]'], ['/help', '[data-manifesto]'],
    ['/?gl=0', '[data-sky="menu-button"]'], ['/cosmos?gl=0', '[data-instrument]'], ['/help?gl=0', '[data-manifesto]'],
];
const AT = new Date('2026-11-27T16:30:00Z');

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function load(base, address, up, w, h) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, reducedMotion: 'reduce', timezoneId: 'Europe/Paris', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const requests = [], errors = [];
    page.on('request', (r) => requests.push(r.url().startsWith(base) ? r.url().slice(base.length) : r.url()));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().replaceAll(base, '')); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route(/\/tex\/(4k\/|manifest\.4k\.json)/, (r) => r.fulfill({ status: 404 }));
    await page.clock.setFixedTime(AT);
    await page.goto(base + address, { waitUntil: 'load' });
    await page.waitForSelector(up, { timeout: 60000 });
    await page.waitForTimeout(4000);                       // the textures in and faded up
    const png = await page.screenshot({ animations: 'disabled', timeout: 180_000 });   // 26 s at 1920x1080@2 on an integrated GPU
    const seen = await page.evaluate(() => {
        // not display:none, visibility:hidden or opacity 0 (the planet names fade in and out on their own)
        const shown = (el) => {
            if (getComputedStyle(el).visibility === 'hidden') return false;
            for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.opacity === '0') return false; }
            return true;
        };
        const elements = [...document.body.querySelectorAll('*')].filter(shown);
        const words = elements.flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()));
        return { words: words.join(' '), elements: elements.map((e) => `${e.tagName} ${e.getAttribute('class') ?? ''}`).join('\n'), canvases: document.querySelectorAll('canvas').length };
    });
    await ctx.close();
    return {
        ...seen, errors,
        raw: await sharp(png).resize(w / 2, h / 2, { kernel: 'cubic', fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }),
        scripts: requests.filter((u) => /^\/assets\/.*\.(js|css)$/.test(u) && !/workbox-window/.test(u)).length,
        assets: requests.filter((u) => /^\/(tex|data)\//.test(u)).sort().join(' '),
        wallpaper: requests.filter((u) => /wallpaper/i.test(u)).join(' '),
    };
}

// Pixels of the half-size copy (4x4 screenshot pixels each) more than 3 levels apart: edge jitter averages away.
function apart(x, y) {
    let n = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
        if (Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])) > 3) n++;
    }
    return n;
}
const where = (x, y) => { let i = 0; while (x[i] === y[i]) i++; return `…${x.slice(Math.max(0, i - 40), i + 60)}… / …${y.slice(Math.max(0, i - 40), i + 60)}…`; };

async function differences(address, up, w, h) {
    const a = await load(MAIN, address, up, w, h), a2 = await load(MAIN, address, up, w, h), b = await load(BRANCH, address, up, w, h);
    const noise = apart(a.raw, a2.raw), delta = Math.min(apart(b.raw, a.raw), apart(b.raw, a2.raw));
    const faults = [];
    if (b.words !== a.words && b.words !== a2.words) faults.push(`words: ${where(a.words, b.words)}`);
    if (b.elements !== a.elements && b.elements !== a2.elements) faults.push(`visible elements: ${where(a.elements, b.elements)}`);
    if (b.canvases !== a.canvases) faults.push(`canvases ${a.canvases}/${b.canvases}`);
    if (b.scripts !== a.scripts) faults.push(`scripts and sheets ${a.scripts}/${b.scripts}`);
    if (b.assets !== a.assets) faults.push(`textures and stars ${a.assets} / ${b.assets}`);
    if (b.wallpaper) faults.push(`asked for ${b.wallpaper}`);
    const fresh = b.errors.filter((e) => !a.errors.includes(e) && !a2.errors.includes(e));
    if (fresh.length) faults.push(`new console errors ${fresh.join(' | ')}`);
    if (delta > noise) faults.push(`pixels off: main vs main ${noise}, branch vs main ${delta}`);
    return { faults, saw: `pixels off ${noise} main/main, ${delta} branch/main; ${b.words.length} characters shown, ${b.canvases} canvases, ${b.scripts} scripts and sheets, ${b.assets ? b.assets.split(' ').length : 0} textures and stars` };
}

let failed = 0;
for (const [address, up] of PAGES) {
    for (const [w, h] of SIZES) {
        let got = await differences(address, up, w, h), again = '';
        if (got.faults.length) { again = ` (second run; the first: ${got.faults.join('; ')})`; got = await differences(address, up, w, h); }
        if (got.faults.length) failed++;
        console.log(`${got.faults.length ? 'FAIL' : 'PASS'}  ${address} ${w}x${h}  ${got.faults.join('; ') || got.saw}${again}`);
    }
}
await browser.close();
console.log(failed ? `\n${failed} FAILED` : `\nThe same as main at ${PAGES.length} addresses and ${SIZES.length} sizes.`);
process.exit(failed ? 1 : 0);
