// The 60-second capture for the owner: ignition, idle breathing, scrub and snap back, tilt Dial to Cosmos,
// Float to Stand, then the rhythms (DAY, YEAR) where the Sun and Moon walk the ring, on a desktop window and a
// phone-sized one. Real pointer events through Edge; the page's compositor frames are recorded over the DevTools
// protocol (CDP screencast) and encoded with ffmpeg (on the PATH, or the winget link), so no browser download.
//   node scripts/capture/video.mjs [--base http://localhost:5199] [--out ../docs/capture/video] [--only desktop|phone]
// Output (gitignored): <out>/desktop-1280x800.mp4 and <out>/phone-390x844.mp4, about 60 s each.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const ONLY = arg('--only', null);
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), arg('--out', '../../../docs/capture/video'));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function session(name, w, h, dpr) {
    const tmp = path.join(os.tmpdir(), `celestium-video-${name}`);
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    const frames = [];
    cdp.on('Page.screencastFrame', async (f) => {
        const file = `f${String(frames.length).padStart(6, '0')}.jpg`;
        writeFileSync(path.join(tmp, file), Buffer.from(f.data, 'base64'));
        frames.push({ t: f.metadata.timestamp, file });
        await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 82, everyNthFrame: 2 });
    const pause = (ms) => page.waitForTimeout(ms);
    const bodies = async () => JSON.parse(await page.locator('canvas[data-sky="gl"]').getAttribute('data-gl-bodies'));
    const drag = async (x0, y0, x1, y1, ms) => {
        await page.mouse.move(x0, y0);
        await page.mouse.down();
        const steps = Math.max(8, Math.round(ms / 25));
        for (let i = 1; i <= steps; i++) { await page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); await pause(ms / steps); }
        return () => page.mouse.up();
    };
    const chip = (label) => page.locator('[data-sky="frames"] button', { hasText: label }).click();
    const rhythm = (label) => page.locator('[data-sky="controls"] button', { hasText: label }).click();
    const wide = w >= 768 && h >= 480;

    await page.goto(`${BASE}/?gl=1&intro=1`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    await pause(5200);                                                    // the ignition (2.8 s) and a moment of the finished sky
    await pause(5000);                                                    // idle: the camera breathes, the labels hold
    let b = await bodies();
    const up = await drag(b.earth.x, b.earth.y, b.earth.x + Math.min(w * 0.3, 380), b.earth.y, 3500);   // scrub: grab the planet and turn time
    await pause(1500);
    await up();                                                           // let go: it eases back to now
    await pause(3500);
    await drag(w * 0.08, h * 0.5, w * 0.08, h * 0.5 + h * 0.4, 2500).then((f) => f());   // tilt: drag the sky down, the ring flattens into the Dial
    await pause(3500);
    await drag(w * 0.08, h * 0.8, w * 0.08, h * 0.25, 2500).then((f) => f());            // and back up to the wide view
    await pause(2500);
    await chip('STAND'); await pause(5500);                               // Float to Stand: the camera rides the Earth
    await chip('FLOAT'); await pause(4000);
    if (wide) {
        await rhythm('DAY'); await pause(9000);                           // a day passes in seconds: the Earth turns, the Sun and Moon walk
        await rhythm('YEAR'); await pause(6500);                          // a year: the Earth's spin is held, the Sun and Moon walk the ring
        await rhythm('NOW'); await pause(2500);
    } else {
        b = await bodies();
        const rel = await drag(b.earth.x, b.earth.y, b.earth.x - Math.min(w * 0.3, 160), b.earth.y, 2500);   // phones have no rhythm buttons: scrub the other way
        await pause(1500); await rel(); await pause(6000);
    }
    await pause(2500);
    await cdp.send('Page.stopScreencast');
    await ctx.close();
    // Variable frame rate: each frame is shown until the next one arrived.
    const lines = frames.flatMap((f, i) => [`file '${f.file}'`, `duration ${(((frames[i + 1]?.t ?? f.t + 0.04) - f.t) || 0.033).toFixed(4)}`]);
    const list = [...lines, `file '${frames.at(-1).file}'`].join('\n') + '\n';
    writeFileSync(path.join(tmp, 'list.txt'), list);
    const winget = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe');
    const ffmpeg = existsSync(winget) ? winget : 'ffmpeg';
    const out = path.join(OUT, `${name}.mp4`);
    const r = spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-vsync', 'vfr', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '24', '-preset', 'fast', out], { stdio: 'inherit' });
    rmSync(tmp, { recursive: true, force: true });
    if (r.status !== 0) throw new Error('ffmpeg failed');
    const secs = frames.length ? frames.at(-1).t - frames[0].t : 0;
    console.log(`saved ${out}  (${frames.length} frames over ${secs.toFixed(1)} s)`);
}

if (!ONLY || ONLY === 'desktop') await session('desktop-1280x800', 1280, 800, 1);
if (!ONLY || ONLY === 'phone') await session('phone-390x844', 390, 844, 2);
await browser.close();
