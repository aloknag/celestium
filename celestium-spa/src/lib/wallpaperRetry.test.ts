import { describe, expect, it } from 'vitest';
import { RETRY, retryDelayMs } from './wallpaperRetry';

const MIN = 60_000;

describe('trying the GPU sky again after the watchdog', () => {
    it('waits 5 minutes the first time', () => {
        expect(retryDelayMs(null, 0)).toBe(5 * MIN);
    });

    it('doubles each time it is slow again soon after, up to an hour', () => {
        const waits = [];
        let wait: number | null = null;
        for (let i = 0; i < 7; i++) {
            wait = retryDelayMs(wait, 30_000);             // slow again half a minute after coming back
            waits.push(wait / MIN);
        }
        expect(waits).toEqual([5, 10, 20, 40, 60, 60, 60]);
    });

    it('starts over after the sky ran well for 10 minutes', () => {
        expect(retryDelayMs(40 * MIN, RETRY.healthyMs - 1)).toBe(60 * MIN);
        expect(retryDelayMs(40 * MIN, RETRY.healthyMs)).toBe(5 * MIN);
    });
});
