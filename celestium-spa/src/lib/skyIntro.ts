// Ignition: the first-visit intro timeline (≤ 3 s). Pure: the renderer maps real elapsed time to
// introClock(), then reads each part's 0..1 progress. Reduced motion never plays it.

export interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }

export interface IntroParts {
    sun: number;          // Sun blooms on the ring
    ring: number;         // the ring draws itself
    moon: number;         // the Moon slides into place
    stars: number;        // catalogue stars fade up
    milkyWay: number;
    earth: number;        // the Earth emerges from the dark
    lights: number;       // night-side city lights switch on
    atmosphere: number;
    title: number;        // DOM title card: rises, holds, falls (not monotonic)
}

export const INTRO_MS = 2800;
export const SKIP_CATCHUP_MS = 250;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const span = (t: number, from: number, to: number) => clamp01((t - from) / (to - from));
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const smooth = (x: number) => x * x * (3 - 2 * x);

export function introParts(t: number): IntroParts {
    return {
        sun: easeOut(span(t, 0, 900)),
        ring: easeInOut(span(t, 350, 1500)),
        moon: easeInOut(span(t, 700, 1700)),
        stars: easeOut(span(t, 200, 1800)),
        milkyWay: easeInOut(span(t, 400, 2200)),
        earth: easeOut(span(t, 900, 2400)),
        lights: easeInOut(span(t, 1500, 2700)),
        atmosphere: easeInOut(span(t, 1000, 2600)),
        title: smooth(span(t, 200, 700)) - smooth(span(t, 1900, 2600)),
    };
}

// The i-th of n constellation labels names itself in sequence, ~50 ms apart.
export function labelProgress(t: number, i: number, n: number): number {
    const start = 600 + (i * 600) / Math.max(1, n - 1);
    return smooth(span(t, start, start + 500));
}

// Real elapsed ms since the intro began → intro time. A skip sprints to the end in SKIP_CATCHUP_MS
// instead of cutting, so the scene never jumps.
export function introClock(elapsedMs: number, skippedAtMs: number | null): number {
    const e = Math.max(0, elapsedMs);
    if (skippedAtMs === null || e <= skippedAtMs) return Math.min(e, INTRO_MS);
    const from = Math.min(skippedAtMs, INTRO_MS);
    return from + (INTRO_MS - from) * Math.min(1, (e - skippedAtMs) / SKIP_CATCHUP_MS);
}

export function shouldPlayIntro(o: { reduced: boolean; seenBefore: boolean; mode: 'auto' | 'always' | 'never' }): boolean {
    if (o.reduced || o.mode === 'never') return false;
    return o.mode === 'always' || !o.seenBefore;
}

const KEY = 'celestium.ignited.v1';

// Blocked or missing storage counts as "seen": better to skip the intro than replay it every visit.
export function readIgnited(storage: StorageLike | null): boolean {
    try {
        return storage === null || storage.getItem(KEY) === '1';
    } catch {
        return true;
    }
}

export function markIgnited(storage: StorageLike | null): void {
    try {
        storage?.setItem(KEY, '1');
    } catch {
        // private mode or quota: nothing to remember it with
    }
}
