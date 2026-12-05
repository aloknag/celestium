// Runtime assets: the manifest written by scripts/assets/build.mjs, WebP maps decoded off the main
// thread by createImageBitmap, and the packed star catalogue. Everything is served from our own origin.

export type MapName = 'earthDay' | 'earthLights' | 'clouds' | 'moon' | 'milkyWay';
export const MAP_NAMES: readonly MapName[] = ['earthDay', 'earthLights', 'clouds', 'moon', 'milkyWay'];

export interface ManifestMap { file: string; bytes: number; width: number; height: number; channels: number; srgb: boolean }
export interface Manifest {
    version: number;
    tier: string;
    stars: { file: string; count: number };
    faintStars?: { file: string; count: number; decorative: boolean };   // procedural, not catalogued (docs/ASSETS.md)
    maps: Record<MapName, ManifestMap>;
}

const ROOT = `${import.meta.env.BASE_URL}tex/`;

// With the GPU sky the default, a script in <head> has already asked for the manifest and the Earth map
// (vite-plugins/gpuPreload.ts): its answer is taken once; if it failed, or there was none, ask now.
export function ask(url: string): Promise<Response> {
    const early = (window as { __gpuEarly?: Record<string, Promise<Response>> }).__gpuEarly;
    const key = new URL(url, window.location.href).href;
    const got = early?.[key];
    if (!early || !got) return fetch(url);
    delete early[key];
    return got.catch(() => fetch(url));
}

// The dev server answers a missing file with index.html, so a non-JSON body counts as "absent".
async function fetchJson<T>(url: string): Promise<T | null> {
    try {
        const res = await ask(url);
        if (!res.ok) return null;
        return (await res.json()) as T;
    } catch {
        return null;
    }
}

// The 4k tier is not committed (docs/ASSETS.md): when its manifest is absent, use 2k.
export async function fetchManifest(want: '2k' | '4k'): Promise<Manifest | null> {
    if (want === '4k') {
        const m = await fetchJson<Manifest>(`${ROOT}manifest.4k.json`);
        if (m) return m;
    }
    return fetchJson<Manifest>(`${ROOT}manifest.json`);
}

export const assetUrl = (file: string): string => new URL(file, new URL(ROOT, window.location.href)).href;

export async function fetchBitmap(file: string): Promise<ImageBitmap> {
    const res = await ask(assetUrl(file));
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    return createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

export interface StarData { data: ArrayBuffer; count: number }

export async function fetchStars(file: string): Promise<StarData> {
    const res = await fetch(assetUrl(file));
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    return { data: buf.slice(4), count: new DataView(buf).getUint32(0, true) }; // see scripts/assets/stars.mjs
}
