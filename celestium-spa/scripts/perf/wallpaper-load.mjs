// What the wallpaper's 30 fps costs next to the sky page's 60, for the same view: frames a second, JavaScript and GPU
// time per frame (the page's own meter, ?perf=1), the GPU engine use of the browser's GPU process (Windows performance
// counters) and the CPU time of all the browser's processes. The two are interleaved, --rounds times, so the machine's
// drift hits both. Windows only.
//
//   node scripts/perf/wallpaper-load.mjs [--base http://localhost:5199] [--secs 12] [--rounds 2] [--size 1920x1080]
//        [--views float,system] [--q standard]
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5199');
const SECS = +arg('--secs', 12);
const ROUNDS = +arg('--rounds', 2);
const [W, H] = arg('--size', '1920x1080').split('x').map(Number);
const VIEWS = arg('--views', 'float,system').split(',');
const Q = arg('--q', '') ? `&q=${arg('--q', '')}` : '';

const run = promisify(execFile);
const ps = async (script) => (await run('powershell', ['-NoProfile', '-Command', script], { maxBuffer: 1 << 24 })).stdout.trim();

const server = await chromium.launchServer({ channel: 'msedge', headless: true });
const browser = await chromium.connect(server.wsEndpoint());
const root = server.process().pid;

// every process of this browser, and their CPU time (100 ns units)
const tree = async () => JSON.parse(await ps(`$all = Get-CimInstance Win32_Process; $ids = @(${root}); do { $more = $all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId }; $ids += $more.ProcessId } while ($more); ` +
    `$all | Where-Object { $ids -contains $_.ProcessId } | ForEach-Object { [pscustomobject]@{ pid = $_.ProcessId; cpu = [double]($_.KernelModeTime + $_.UserModeTime); gpu = [bool]($_.CommandLine -match '--type=gpu-process') } } | ConvertTo-Json -Compress`));

async function measure(query) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/${query}${Q}&perf=1`, { waitUntil: 'load' });
    await page.waitForSelector('canvas[data-gl-ready="1"]', { timeout: 60000 });
    await page.waitForTimeout(5000);                                            // textures faded in, controller settled
    const before = await tree();
    const gpuPid = before.find((p) => p.gpu)?.pid;
    const t0 = Date.now();
    const samples = ps(`(Get-Counter '\\GPU Engine(pid_${gpuPid}_*)\\Utilization Percentage' -SampleInterval 1 -MaxSamples ${SECS} -ErrorAction SilentlyContinue | ForEach-Object { ($_.CounterSamples | Measure-Object CookedValue -Sum).Sum }) -join ' '`);
    await page.evaluate(() => window.__celestium.reset());
    await page.waitForTimeout(SECS * 1000);
    const perf = await page.evaluate(() => window.__celestium.perf());
    const gpu = (await samples).split(' ').map(Number).filter((v) => Number.isFinite(v));
    const after = await tree();
    const secs = (Date.now() - t0) / 1000;
    const cpu = after.reduce((s, p) => s + p.cpu - (before.find((q) => q.pid === p.pid)?.cpu ?? p.cpu), 0) / 1e7;
    await ctx.close();
    return { fps: perf.fps, drawMs: perf.cpuP50, gpuMs: perf.gpuP50, scale: perf.scale, tier: perf.tier, gpuUse: gpu.reduce((a, b) => a + b, 0) / (gpu.length || 1), cpuUse: (100 * cpu) / secs };
}

const rows = [];
for (let r = 0; r < ROUNDS; r++) {
    for (const view of VIEWS) {
        for (const [name, query] of [['page 60', `?tour=0&intro=0&frame=${view}`], ['wallpaper 30', `?wallpaper=1&views=${view}`]]) {
            const m = await measure(query);
            rows.push({ round: r + 1, view, name, ...m });
            console.log(`r${r + 1} ${view.padEnd(7)} ${name.padEnd(13)} ${m.fps.toFixed(1)} fps  draw ${m.drawMs.toFixed(2)} ms  gpu ${m.gpuMs === null ? 'n/a' : m.gpuMs.toFixed(2)} ms/frame  GPU engine ${m.gpuUse.toFixed(1)} %  CPU ${m.cpuUse.toFixed(0)} % of a core  scale ${m.scale}  ${m.tier}`);
        }
    }
}
await browser.close();
await server.close();

console.log(`\n${W}x${H}, means of ${ROUNDS} rounds of ${SECS} s`);
for (const view of VIEWS) {
    for (const name of ['page 60', 'wallpaper 30']) {
        const rs = rows.filter((x) => x.view === view && x.name === name);
        const mean = (k) => rs.reduce((a, b) => a + (b[k] ?? 0), 0) / rs.length;
        console.log(`  ${view.padEnd(7)} ${name.padEnd(13)} ${mean('fps').toFixed(1)} fps  draw ${mean('drawMs').toFixed(2)} ms  gpu ${mean('gpuMs').toFixed(2)} ms/frame  GPU engine ${mean('gpuUse').toFixed(1)} %  CPU ${mean('cpuUse').toFixed(0)} %`);
    }
}
