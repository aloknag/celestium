// URL switches for the GPU landing. Opt-in with gl=1 until lib/glDefault.ts turns it on for everyone (then gl=0 opts
// out); while it is off for a URL, nothing here is read.
import { GPU_BY_DEFAULT } from './glDefault';
import type { Insets } from './wallpaperLayout';

export type Tier = 'lite' | 'standard' | 'cinematic';
export type FrameMode = 'float' | 'stand' | 'dial' | 'mysky' | 'system';
export type Handedness = 'physical' | 'mirror';
export type WallpaperView = FrameMode | 'instrument';
export const WALLPAPER_VIEWS: readonly WallpaperView[] = ['float', 'stand', 'dial', 'mysky', 'system', 'instrument'];

export interface GlParams {
    enabled: boolean;                       // ?gl=1
    tier: Tier | null;                      // ?q=lite|standard|cinematic
    frame: FrameMode;                       // ?frame=float|stand|dial|mysky|system
    pitchDeg: number | null;                // ?pitch=18..90 (Cosmos..Dial)
    lat: number;                            // ?lat= the "you" pin (D4: no geolocation prompt)
    lon: number;                            // ?lon=
    pinned: boolean;                        // the URL gave a pin (?lat= or ?lon=), not the default one
    fixedMs: number | null;                 // ?t= epoch ms or ISO: freeze model time (deterministic stills)
    perf: boolean;                          // ?perf=1
    intro: 'auto' | 'always' | 'never';     // ?intro=1 forces, ?intro=0 suppresses
    grid: boolean;                          // ?grid=1: debug graticule on the Earth (red = 0°, green = 90°E, cyan = 90°W)
    capture: boolean;                       // ?cap=1: with ?t=, read as live (no SIMULATED badge) for stills and video
    standSide: 'auto' | 'near' | 'far';     // ?stand=: auto = near the user below the Dial, far in it; near / far force a side
    faint: boolean;                         // ?faint=0 leaves out the decorative faint stars (to see the sky without them)
    hand: Handedness | null;                // ?hand=mirror|physical: starts the Menu's Earth setting; null = not in the URL, so the stored value decides
    tour: boolean | null;                   // ?tour=0|1: forces the auto tour off or on; null = the Menu setting decides
    tourMs: [number, number] | null;        // ?tourMs=idle,dwell: shorter tour times (milliseconds, at least 200) for tests and captures
    frameSet: boolean;                      // the URL chose a frame (?frame=float|stand|dial|mysky|system): that pins the view and turns the tour off
    wallpaper: boolean;                     // ?wallpaper=1: no controls, no input, no ignition, real time, 30 fps, the views take turns
    everyMs: number;                        // ?every= seconds each view stays, 10 to a day (default 60)
    views: readonly WallpaperView[];        // ?views= the ones that take turns (default all)
    safe: Insets | null;                    // ?safe=top,right,bottom,left px: the wallpaper's margins, instead of the detected ones
}

// D4: Paris until M1 brings an approximate location.
export const DEFAULT_LAT = 48.86;
export const DEFAULT_LON = 2.35;

const TIERS: readonly string[] = ['lite', 'standard', 'cinematic'];

const num = (v: string | null): number | null => {
    if (v === null || v.trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

const inRange = (v: number | null, lo: number, hi: number, fallback: number): number =>
    v !== null && v >= lo && v <= hi ? v : fallback;

const OFF: GlParams = {
    enabled: false, tier: null, frame: 'float', pitchDeg: null, lat: DEFAULT_LAT, lon: DEFAULT_LON,
    fixedMs: null, perf: false, intro: 'auto', grid: false, capture: false, standSide: 'auto', faint: true, hand: null, tour: null, tourMs: null, frameSet: false, pinned: false,
    wallpaper: false, everyMs: 60_000, views: WALLPAPER_VIEWS, safe: null,
};

// Where the GPU sky is off (without gl=1, or with gl=0 once it is the default), every other switch is ignored: the
// Canvas 2D landing must not change for any URL. The one exception is wallpaper=1, which it honours by showing no controls.
export function parseGlParams(search: string): GlParams {
    const q = new URLSearchParams(search);
    const wallpaper = q.get('wallpaper') === '1';
    if (GPU_BY_DEFAULT ? q.get('gl') === '0' : q.get('gl') !== '1') return wallpaper ? { ...OFF, wallpaper } : OFF;
    const every = num(q.get('every'));
    const named = (q.get('views') ?? '').toLowerCase().split(',').map(v => v.trim());
    const views = WALLPAPER_VIEWS.filter(v => named.includes(v));
    const safe = (q.get('safe') ?? '').split(',').map(v => num(v)), ok = (v: number | null): v is number => v !== null && v >= 0;
    const pitch = num(q.get('pitch'));
    const t = q.get('t');
    let fixedMs: number | null = null;
    if (t !== null) {
        const ms = /^\d+$/.test(t) ? Number(t) : Date.parse(t);
        fixedMs = Number.isFinite(ms) ? ms : null;
    }
    const frame = q.get('frame');
    const tier = q.get('q');
    const intro = q.get('intro');
    const tourMs = (q.get('tourMs') ?? '').split(',').map(Number);
    return {
        enabled: true,
        tier: tier !== null && TIERS.includes(tier) ? (tier as Tier) : null,
        frame: frame === 'stand' || frame === 'dial' || frame === 'mysky' || frame === 'system' ? frame : 'float',
        pitchDeg: pitch === null ? null : Math.min(90, Math.max(18, pitch)),
        lat: inRange(num(q.get('lat')), -90, 90, DEFAULT_LAT),
        lon: inRange(num(q.get('lon')), -180, 180, DEFAULT_LON),
        pinned: inRange(num(q.get('lat')), -90, 90, DEFAULT_LAT) !== DEFAULT_LAT || inRange(num(q.get('lon')), -180, 180, DEFAULT_LON) !== DEFAULT_LON,
        fixedMs: wallpaper ? null : fixedMs,
        perf: q.get('perf') === '1',
        intro: wallpaper || intro === '0' ? 'never' : intro === '1' ? 'always' : 'auto',
        grid: q.get('grid') === '1',
        capture: q.get('cap') === '1',
        faint: q.get('faint') !== '0',
        standSide: q.get('stand') === 'near' ? 'near' : q.get('stand') === 'far' ? 'far' : 'auto',
        hand: q.get('hand') === 'mirror' || q.get('hand') === 'physical' ? (q.get('hand') as Handedness) : null,
        tour: wallpaper || q.get('tour') === '0' ? false : q.get('tour') === '1' ? true : null,
        tourMs: tourMs.length === 2 && tourMs.every(v => v >= 200) ? [tourMs[0], tourMs[1]] : null,
        frameSet: frame === 'float' || frame === 'stand' || frame === 'dial' || frame === 'mysky' || frame === 'system',
        wallpaper,
        everyMs: Math.min(86_400, Math.max(10, every ?? 60)) * 1000,
        views: views.length ? views : WALLPAPER_VIEWS,
        safe: wallpaper && safe.length === 4 && safe.every(ok) ? { top: safe[0], right: safe[1], bottom: safe[2], left: safe[3] } : null,
    };
}

// Whether this URL gets the new /cosmos and /help, and the Menu keeps its query: with the GPU sky, or for every URL
// once it is the default (gl=0 then means the new pages without the GPU).
export const newPages = (search: string): boolean => GPU_BY_DEFAULT || parseGlParams(search).enabled;
