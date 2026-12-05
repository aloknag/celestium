// Proof of the prepared switch (src/lib/glDefault.ts) turned ON, against a build of a copy with it flipped (not
// committed): build it with  git archive HEAD celestium-spa | tar -x  somewhere, set GPU_BY_DEFAULT to true there,
// link node_modules, vite build, and serve that dist:  vite preview --outDir <copy>/dist --port 5196
//   node scripts/capture/switch.mjs [--base http://localhost:5196]
// Checks the default and ?gl=0 / ?gl=1 pages, the links, the early requests (also on a throttled link, where a
// script-added preload used to lose the Earth map), and prints what a first visit to / fetches.
import { chromium } from 'playwright-core';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5196');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(path, { w = 1280, h = 800 } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    const errors = [], warnings = [], requests = [], log = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'warning') warnings.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { requests.push(r.url().replace(BASE, '')); log.push(`asked ${r.url().replace(BASE, '')}`); });
    page.on('requestfinished', (r) => log.push(`got ${r.url().replace(BASE, '')}`));
    await page.goto(BASE + path, { waitUntil: 'load' });
    return { ctx, page, errors, warnings, requests, log };
}
const preloads = (page) => page.evaluate(() => [...document.querySelectorAll('link[rel="modulepreload"], link[rel="preload"]')].map((l) => `${l.rel} ${new URL(l.href).pathname}`));
const menuLinks = async (page) => { await page.click('[data-sky="menu-button"]'); await page.waitForTimeout(400); const got = await page.evaluate(() => [...document.querySelectorAll('#sky-menu a')].map((a) => a.getAttribute('href')).filter((h) => h.startsWith('/'))); await page.keyboard.press('Escape'); return got.join(' '); };
const gpuAsset = (u) => /\/(tex|data)\//.test(u);

// 1. No switch in the URL: the GPU sky, with its chunk hinted and the manifest and Earth map asked for with the page.
{
    const { ctx, page, errors, warnings, requests, log } = await open('/?intro=0&tour=0');
    const ready = await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 }).then(() => true, () => false);
    await page.waitForTimeout(4000);                         // Chrome warns about an unused preload a few seconds after load
    const links = await preloads(page);
    check('/: the GPU sky, no URL switch', ready && (await page.locator('[data-sky="frames"]').count()) === 1);
    check('/: preload hints for the GPU chunk and its stylesheet', links.some((l) => /^modulepreload \/assets\/index-/.test(l)) && links.some((l) => /^preload .*\.css$/.test(l)), links.join(' | '));
    const when = (re) => log.findIndex((e) => re.test(e));
    const [map, manifest, script] = [when(/^asked \/tex\/2k\/earthDay/), when(/^asked \/tex\/manifest\.json/), when(/^got \/assets\/index-.*\.js/)];
    check('/: the manifest and the Earth map are asked for before the main script has arrived', map >= 0 && manifest >= 0 && map < script && manifest < script, `${manifest} ${map} ${script}`);
    const unused = warnings.filter((w) => /preload/i.test(w));
    check('/: every preload is used', unused.length === 0, unused.join(' | ').slice(0, 300));
    const twice = requests.filter((u, i) => /\/(assets|tex)\//.test(u) && requests.indexOf(u) !== i);
    check('/: nothing asked for early is fetched twice', twice.length === 0, twice.join(' '));
    const kept = await menuLinks(page);
    check('/: the Menu keeps the URL switches, as with ?gl=1 today', kept === '/cosmos?intro=0&tour=0 /help?intro=0&tour=0', kept);
    await page.click('[data-sky="menu-button"]'); await page.getByRole('link', { name: 'Open the instrument' }).click();
    const up = await page.waitForSelector('[data-instrument][data-sky-up="1"]', { timeout: 30000 }).then(() => true, () => false);
    check('/ to the instrument: the same sky, on the dial', up);
    check('/: no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
}
// On a throttled link (9 Mbit/s, 170 ms) the Earth map is still downloading when the renderer asks for it.
{
    const lost = [], times = [];
    for (let i = 0; i < 6; i++) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
        const page = await ctx.newPage();
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: (9 * 1e6) / 8, uploadThroughput: (1.5 * 1e6) / 8 });
        page.on('console', (m) => { if (/Failed to fetch/.test(m.text())) lost.push(m.text().slice(0, 80)); });
        await page.goto(`${BASE}/?q=standard&tour=0`, { waitUntil: 'commit' });
        await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
        times.push(await page.evaluate(() => Math.round(performance.now())));
        await ctx.close();
    }
    check('throttled: nothing asked for early is lost (six loads)', lost.length === 0 && times.every((t) => t < 6000), `drawable ${times.join(' ')} ms ${lost.join(' | ')}`);
}
// 2. /cosmos and /help without a switch: the new pages.
{
    const { ctx, page, errors } = await open('/cosmos');
    const up = await page.waitForSelector('[data-instrument][data-sky-up="1"]', { timeout: 60000 }).then(() => true, () => false);
    check('/cosmos: the new Instrument over the GPU sky', up);
    check('/cosmos: no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
    const help = await open('/help');
    await help.page.waitForSelector('[data-manifesto]', { timeout: 15000 }).catch(() => {});
    check('/help: the new Manifesto', (await help.page.locator('[data-manifesto]').count()) === 1 && help.errors.length === 0);
    await help.ctx.close();
}
// 3. ?gl=0: the Canvas 2D landing and the flat Instrument, nothing of the GPU asked for, links keeping ?gl=0.
{
    const { ctx, page, errors, requests } = await open('/?gl=0');
    await page.waitForTimeout(2500);
    check('?gl=0 /: the Canvas 2D landing', (await page.locator('canvas[data-sky="gl"]').count()) === 0 && (await page.locator('[data-sky="frames"]').count()) === 0 && (await page.locator('canvas').count()) === 1);
    check('?gl=0 /: no preload hint, no GPU asset or texture', (await preloads(page)).length === 0 && !requests.some(gpuAsset), requests.filter(gpuAsset).join(' '));
    const links = await menuLinks(page);
    check('?gl=0 /: the Menu keeps ?gl=0', links === '/cosmos?gl=0 /help?gl=0', links);
    await page.click('[data-sky="menu-button"]'); await page.getByRole('link', { name: 'Open the instrument' }).click();
    await page.waitForSelector('[data-instrument]');
    await page.waitForTimeout(1500);
    const flat = await page.evaluate(() => ({ dial: getComputedStyle(document.querySelector('[data-dial]')).visibility, two: getComputedStyle(document.querySelector('canvas')).visibility, up: document.querySelector('[data-instrument]').dataset.skyUp, url: location.search }));
    check('?gl=0 to the instrument: the flat dial, no 2D sky behind, ?gl=0 kept', flat.dial === 'visible' && flat.two === 'hidden' && flat.up === '0' && flat.url === '?gl=0', JSON.stringify(flat));
    await page.getByRole('link', { name: 'The manifesto' }).click();
    await page.waitForSelector('[data-manifesto]');
    await page.getByRole('link', { name: 'Back to the instrument' }).click();
    await page.waitForSelector('[data-instrument]');
    check('?gl=0: the manifesto and back, still ?gl=0', new URL(page.url()).search === '?gl=0', page.url());
    check('?gl=0: no GPU asset anywhere on the way', !requests.some(gpuAsset), requests.filter(gpuAsset).join(' '));
    check('?gl=0: no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
}
// 4. ?gl=1 still asks for the GPU sky.
{
    const { ctx, page } = await open('/?gl=1&intro=0&tour=0');
    const ready = await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 }).then(() => true, () => false);
    check('?gl=1: the GPU sky', ready);
    await ctx.close();
}

// What a first visit to / fetches, up to the end of the ignition, gzip as served (a phone: 390x844, Standard).
{
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    const seen = new Map();
    cdp.on('Network.requestWillBeSent', (e) => seen.set(e.requestId, { url: e.request.url, at: e.timestamp, bytes: 0 }));
    cdp.on('Network.loadingFinished', (e) => { const r = seen.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
    await page.goto(`${BASE}/?q=standard&intro=1&tour=0`, { waitUntil: 'commit' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    const readyAt = await page.evaluate(() => performance.now());
    await page.waitForTimeout(6000);
    const rows = [...seen.values()].filter((r) => r.url.startsWith(BASE)).map((r) => ({ file: r.url.replace(BASE, ''), kB: r.bytes / 1000 }));
    console.log(`\nFirst visit to /, phone, Standard (the scene drawable after ${Math.round(readyAt)} ms on localhost). Transfer, kB:`);
    for (const r of rows) console.log(`  ${r.kB.toFixed(1).padStart(7)}  ${r.file}`);
    console.log(`  ${rows.reduce((a, r) => a + r.kB, 0).toFixed(1).padStart(7)}  total (${rows.length} requests; the service worker's precache is not counted)`);
    await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
