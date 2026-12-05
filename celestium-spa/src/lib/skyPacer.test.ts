import { describe, expect, it } from 'vitest';
import { frameDue, WALLPAPER_FRAME_MS } from './skyPacer';

// The intervals between drawn frames when a display calls back every vsyncMs (give or take jitterMs).
function drawn(vsyncMs: number, capMs: number, jitterMs = 0, n = 600): number[] {
    let last = 0, k = 0;
    const out: number[] = [];
    for (let i = 1; i <= n; i++) {
        const t = i * vsyncMs + (jitterMs ? ((k++ % 3) - 1) * jitterMs : 0);
        if (!frameDue(t - last, capMs)) continue;
        out.push(t - last);
        last = t;
    }
    return out.slice(1);                       // the first one starts at 0, not at a frame
}

const fps = (intervals: number[]) => 1000 / (intervals.reduce((a, b) => a + b, 0) / intervals.length);

describe('the 30 fps cap', () => {
    it('draws every frame when there is no cap', () => {
        expect(frameDue(0, 0)).toBe(true);
        expect(frameDue(-5, 0)).toBe(true);                       // the first callback can carry an earlier timestamp
        expect(drawn(1000 / 60, 0)).toHaveLength(599);
    });

    it.each([
        [60, 30], [59.94, 29.97], [120, 30], [90, 30], [30, 30], [144, 28.8], [75, 25], [100, 25], [165, 27.5],
    ])('on a %s Hz display draws at %s fps: never faster than 30', (hz, want) => {
        const got = drawn(1000 / hz, WALLPAPER_FRAME_MS);
        expect(fps(got)).toBeCloseTo(want, 1);
        for (const d of got) expect(d).toBeLessThanOrEqual(WALLPAPER_FRAME_MS * 1.25);
    });

    it('keeps to every second frame through the display\'s jitter', () => {
        for (const d of drawn(1000 / 60, WALLPAPER_FRAME_MS, 1)) expect(Math.abs(d - WALLPAPER_FRAME_MS)).toBeLessThan(2.5);
    });
});
