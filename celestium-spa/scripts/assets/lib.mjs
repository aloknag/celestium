// Shared helpers for the asset pipeline (build-time tooling only; nothing here ships to the browser).
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); // celestium-spa/
export const SRC = path.join(ROOT, 'assets-src');       // masters, gitignored, never committed
export const OUT_TEX = path.join(ROOT, 'public', 'tex');
export const OUT_DATA = path.join(ROOT, 'public', 'data');
export const LOCK = path.join(ROOT, 'scripts', 'assets', 'sources.lock.json');

// A generic client name: no contact details, no project name in outgoing requests.
export const UA = 'asset-fetch/1 (build tooling)';

export const ensureDir = (d) => mkdir(d, { recursive: true });

export function sha256File(file) {
    return new Promise((resolve, reject) => {
        const h = createHash('sha256');
        createReadStream(file).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
    });
}

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

export async function exists(file) {
    try { await stat(file); return true; } catch { return false; }
}

export async function readJson(file, fallback) {
    try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

export const writeJson = (file, obj) => writeFile(file, JSON.stringify(obj, null, 2) + '\n');

// Run `fn` over `items` with at most `n` in flight.
export async function pool(n, items, fn) {
    const results = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
        while (next < items.length) {
            const i = next++;
            results[i] = await fn(items[i], i);
        }
    }));
    return results;
}

const MAGIC = {
    jpeg: (b) => b[0] === 0xff && b[1] === 0xd8,
    png: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
    xml: (b) => b.slice(0, 5).toString() === '<?xml',
    any: () => true,
};

// Download to `dest` (atomically) and refuse anything whose first bytes are not what we expect:
// several hosts answer 200 with an HTML page instead of the file.
export async function download(url, dest, { magic = 'any', tries = 3 } = {}) {
    let lastErr;
    for (let attempt = 1; attempt <= tries; attempt++) {
        try {
            const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(180000) });
            if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
            const buf = Buffer.from(await res.arrayBuffer());
            if (!MAGIC[magic](buf)) throw new Error(`unexpected content (${res.headers.get('content-type')}), not a ${magic}`);
            await ensureDir(path.dirname(dest));
            await writeFile(dest + '.part', buf);
            await rename(dest + '.part', dest);
            return buf.length;
        } catch (e) {
            lastErr = e;
            if (e.status === 403 || e.status === 404) break; // retrying a refusal is pointless
            await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
    }
    throw lastErr;
}

export const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
export const kb = (n) => (n / 1024).toFixed(1) + ' kB';
