// Repro for "returning visitors see the OLD app for one visit after every deploy" and proof of the fix.
//
// The installed service worker answers the first visit after a deploy from its precache (the old page); with
// registerType 'autoUpdate' it then updates and takes over in the background, but nothing reloads the open page
// until the next visit. The fix imports registerSW from virtual:pwa-register, which reloads the page when the new
// worker takes control.
//
// Two builds of the app are served from ONE origin by a server whose root can be flipped at runtime (every file
// answers Cache-Control: max-age=0, must-revalidate, and unknown paths get index.html, as on a static host), and ONE
// browser context is kept across the flip so its service worker survives. Each build says which it is in its <title>.
//
//   node scripts/pwa/repro.mjs build <git-rev> <out-dir> <title>    export that revision, set <title>, build it into <out-dir>
//   node scripts/pwa/repro.mjs run <old-dir> <new-dir> [--wait 6000] [--path '/?wallpaper=1']    visit old, flip, visit again, report what the visitor sees
//        (a wallpaper address must come back from the reload still a wallpaper: its query kept, the page inert)
//   node scripts/pwa/repro.mjs stay <old-dir> <new-dir> [--path '/?wallpaper=1'] [--fail-once]    one page stays open across the
//        deploy, and its clock jumps 3 hours at a time: a wallpaper checks for the new version (gl/wallpaperLayer.tsx) and
//        comes back on it, still a wallpaper; any other address stays on the old one, as it does today.
//        --fail-once: the new version's first install fails. Exit 0 when the page ends as described.
//
// run prints the title at load and after the wait, for the first visit after the flip (the one that matters) and the
// next. Exit 0 when the first visit after the flip ends on the new build; 1 when it is stuck on the old one.
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..', '..');
const [cmd, ...rest] = process.argv.slice(2);

if (cmd === 'build') {
    const [rev, out, title] = rest;
    if (!rev || !out || !title) { console.error('usage: repro.mjs build <git-rev> <out-dir> <title>'); process.exit(2); }
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'celestium-pwa-'));
    const repo = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: appDir, encoding: 'utf8' }).stdout.trim();
    const archive = spawnSync('git', ['archive', rev, path.basename(appDir)], { cwd: repo, maxBuffer: 1 << 28 });
    if (archive.status !== 0) { console.error('git archive failed'); process.exit(2); }
    const tar = spawnSync('tar', ['-x'], { cwd: tmp, input: archive.stdout });                // cwd, not -C: GNU tar reads a drive letter as a host name
    if (tar.status !== 0) { console.error('tar failed'); process.exit(2); }
    const src = path.join(tmp, path.basename(appDir));
    symlinkSync(path.join(appDir, 'node_modules'), path.join(src, 'node_modules'), 'junction');
    const index = path.join(src, 'index.html');
    writeFileSync(index, readFileSync(index, 'utf8').replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`));
    const build = spawnSync(process.execPath, [path.join(appDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', path.resolve(out), '--emptyOutDir'], { cwd: src, stdio: 'inherit' });
    rmSync(path.join(src, 'node_modules'), { recursive: false, force: true });          // the junction only, never its target
    rmSync(tmp, { recursive: true, force: true });
    process.exit(build.status ?? 1);
}

if (cmd === 'run' || cmd === 'stay') {
    const { chromium } = await import('playwright-core');
    const [oldDir, newDir] = rest.filter((a, i) => !a.startsWith('--') && !/^\d+$/.test(a) && rest[i - 1] !== '--path');
    const waitMs = Number(rest[rest.indexOf('--wait') + 1]) || 6000;
    const address = rest.includes('--path') ? rest[rest.indexOf('--path') + 1] : '/';
    const wallpaper = /wallpaper=1/.test(address);
    if (!oldDir || !newDir || !existsSync(path.join(oldDir, 'index.html')) || !existsSync(path.join(newDir, 'index.html'))) { console.error('usage: repro.mjs run|stay <old-dir> <new-dir>'); process.exit(2); }
    let root = path.resolve(oldDir), failInstall = false;
    const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.bin': 'application/octet-stream', '.png': 'image/png', '.ico': 'image/x-icon' };
    const server = http.createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://x');
        if (url.pathname === '/__flip') { root = path.resolve(url.searchParams.get('to') === 'new' ? newDir : oldDir); failInstall = url.searchParams.has('fail'); res.end('ok'); return; }
        if (failInstall && url.pathname === '/index.html') { failInstall = false; res.writeHead(503); res.end(); console.log('  (the server failed the new index.html once)'); return; }   // the precache's request
        let file = path.join(root, decodeURIComponent(url.pathname));
        if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, 'index.html');   // SPA rewrite
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'max-age=0, must-revalidate' });
        createReadStream(file).pipe(res);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    const ctx = await browser.newContext();                                              // one context for the whole run: its service worker persists
    const isWallpaper = (page) => page.evaluate(() => /(^|[?&])wallpaper=1(&|$)/.test(location.search) && document.querySelector('#root > div')?.hasAttribute('inert'));
    const flip = async (query = '') => (await ctx.request.get(`${base}/__flip?to=new${query}`)).dispose();

    if (cmd === 'stay') {
        const failOnce = rest.includes('--fail-once');
        const page = await ctx.newPage();
        let loads = 0;
        page.on('load', () => loads++);
        await page.clock.install();
        await page.goto(`${base}${address}`, { waitUntil: 'load' });
        for (let i = 0; i < 300 && !(await page.evaluate(() => navigator.serviceWorker.controller !== null)); i++) await page.waitForTimeout(200);
        await page.waitForTimeout(waitMs);                                                // the page's own chunks are in
        const before = await page.title(), loadsBefore = loads;
        const newTitle = /<title>([^<]*)<\/title>/.exec(readFileSync(path.join(newDir, 'index.html'), 'utf8'))?.[1];
        await flip(failOnce ? '&fail=1' : '');
        const title = () => page.title().catch(() => '(loading)');
        for (let check = 1; check <= (failOnce ? 2 : 1); check++) {
            await page.clock.fastForward('03:01:00');
            for (let i = 0; i < waitMs / 250 && (await title()) !== newTitle; i++) await page.waitForTimeout(250);
            console.log(`  ${check * 3} h later: "${await title()}"`);
        }
        await page.waitForTimeout(waitMs);                                                // a second reload would show here
        const after = await page.title(), reloads = loads - loadsBefore;
        const kept = wallpaper ? await isWallpaper(page) : true;
        console.log(`open page: "${before}" -> "${after}", reloads ${reloads}${wallpaper ? `, still a wallpaper ${kept} (${await page.evaluate(() => location.pathname + location.search)})` : ''}`);
        await browser.close();
        server.close();
        const ok = wallpaper ? after === newTitle && kept && reloads === 1 : after === before && reloads === 0;
        console.log(ok ? `OK: ${wallpaper ? 'the wallpaper came back on the new version' : 'the page stayed as it was'}.` : 'FAIL.');
        process.exit(ok ? 0 : 1);
    }

    const visit = async (label) => {
        const page = await ctx.newPage();
        let reloads = 0;
        page.on('framenavigated', (f) => { if (f === page.mainFrame()) reloads++; });
        await page.goto(`${base}${address}`, { waitUntil: 'load' });
        const atLoad = await page.title();
        await page.waitForTimeout(waitMs);
        const after = await page.title();
        const kept = wallpaper ? await isWallpaper(page) : true;
        if (wallpaper) console.log(`  still a wallpaper after ${waitMs} ms: ${kept} (${await page.evaluate(() => location.pathname + location.search)})`);
        const controlled = await page.evaluate(() => navigator.serviceWorker.controller !== null);
        console.log(`${label.padEnd(34)} at load "${atLoad}", after ${waitMs} ms "${after}", navigations ${reloads}, controlled by a service worker ${controlled}`);
        await page.close();
        return { atLoad, after, kept };
    };
    await visit('visit 1 (old build, installs)');
    await ctx.pages()[0]?.close().catch(() => undefined);
    await flip();
    const first = await visit('visit 2 (first after the deploy)');
    const next = await visit('visit 3 (the next one)');
    await browser.close();
    server.close();
    // what matters: after the wait, the first visit after the deploy shows the same page the next visit does
    const stuck = first.after !== next.after || !first.kept || !next.kept;
    console.log(stuck ? 'STUCK: the first visit after the deploy still shows the old app (or lost the wallpaper).' : 'OK: the first visit after the deploy ends on the new app.');
    process.exit(stuck ? 1 : 0);
}

console.error('usage: repro.mjs build <git-rev> <out-dir> <title> | run|stay <old-dir> <new-dir>');
process.exit(2);
