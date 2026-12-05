// Fetch the master sources into assets-src/ (gitignored). Usage, from celestium-spa/:
//   node scripts/assets/fetch.mjs [--update-lock] [--no-svs]
// Masters are never committed. sources.lock.json (committed) pins the sha256 of every file that was
// used, so a changed upstream file is noticed instead of silently altering the build.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { LOCK, SRC, UA, download, ensureDir, exists, kb, pool, readJson, sha256File, writeJson } from './lib.mjs';
import { MOON, SOURCES, SVS_PROBES } from './sources.mjs';

const updateLock = process.argv.includes('--update-lock');
const trySvs = !process.argv.includes('--no-svs');
const lock = await readJson(LOCK, { files: {} });
const unreachable = [];

async function record(rel, file, url) {
    const sha = await sha256File(file);
    const bytes = (await stat(file)).size;
    const prev = lock.files[rel];
    if (prev && prev.sha256 !== sha && !updateLock) {
        console.warn(`!! ${rel}: upstream changed (sha256 ${sha.slice(0, 12)} vs locked ${prev.sha256.slice(0, 12)}). Re-run with --update-lock after checking the ledger.`);
    } else if (!prev || updateLock) {
        lock.files[rel] = { sha256: sha, bytes, url, date: new Date().toISOString().slice(0, 10) };
    }
}

for (const s of SOURCES) {
    const dest = path.join(SRC, s.id, s.file);
    try {
        if (await exists(dest)) console.log(`have  ${s.id}/${s.file}`);
        else console.log(`get   ${s.id}/${s.file}  ${kb(await download(s.url, dest, { magic: s.magic }))}`);
        await record(`${s.id}/${s.file}`, dest, s.url);
    } catch (e) {
        unreachable.push(`${s.url} -> ${e.message}`);
        console.error(`FAIL  ${s.id}: ${e.message}`);
    }
}

// Moon: 128 tiles, assembled by build.mjs.
{
    const dir = path.join(SRC, MOON.id, 'tiles');
    await ensureDir(dir);
    const jobs = [];
    for (let r = 0; r < MOON.rows; r++) for (let c = 0; c < MOON.cols; c++) jobs.push([r, c]);
    let got = 0, failed = 0;
    await pool(6, jobs, async ([r, c]) => {
        const dest = path.join(dir, `${MOON.zoom}_${r}_${c}.jpg`);
        if (await exists(dest)) return;
        try { await download(MOON.url(r, c), dest, { magic: 'jpeg' }); got++; } catch (e) { failed++; unreachable.push(`${MOON.url(r, c)} -> ${e.message}`); }
    });
    const have = (await readdir(dir)).filter((f) => f.endsWith('.jpg')).length;
    console.log(`moon  ${have}/${jobs.length} tiles (${got} new, ${failed} failed)`);
    if (have === jobs.length) {
        const sums = [];
        for (const f of (await readdir(dir)).sort()) sums.push(f + ':' + (await sha256File(path.join(dir, f))).slice(0, 16));
        const { createHash } = await import('node:crypto');
        const sha = createHash('sha256').update(sums.join('\n')).digest('hex');
        const prev = lock.files['moon-wac/tiles'];
        if (prev && prev.sha256 !== sha && !updateLock) console.warn('!! moon-wac/tiles: upstream changed');
        else if (!prev || updateLock) lock.files['moon-wac/tiles'] = { sha256: sha, bytes: have, url: MOON.url('{row}', '{col}'), date: new Date().toISOString().slice(0, 10) };
    }
}

// SVS: probe only.
if (trySvs) {
    for (const url of SVS_PROBES) {
        const name = url.split('/').pop();
        const dest = path.join(SRC, 'svs', name);
        if (await exists(dest)) { console.log(`svs   ${name}: already present`); continue; }
        try {
            const res = await fetch(url, { method: 'HEAD', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) });
            if (res.ok) {
                console.log(`svs   ${name}: reachable, downloading ${kb(Number(res.headers.get('content-length') ?? 0))}`);
                await download(url, dest);
            } else {
                console.log(`svs   ${name}: HTTP ${res.status} (unreachable from here)`);
                unreachable.push(`${url} -> HTTP ${res.status}`);
            }
        } catch (e) {
            console.log(`svs   ${name}: ${e.message}`);
            unreachable.push(`${url} -> ${e.message}`);
        }
    }
}

await writeJson(LOCK, lock);
console.log(unreachable.length ? `\nUnreachable (list these in docs/ASSETS.md):\n  ${unreachable.filter((u) => !u.includes('trek.nasa.gov')).join('\n  ')}` : '\nAll sources reachable.');
