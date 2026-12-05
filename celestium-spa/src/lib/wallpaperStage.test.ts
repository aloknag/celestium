import { describe, expect, it } from 'vitest';
import { budgetRatio, PIXEL_BUDGET, screenScale } from './wallpaperStage';

describe('the wallpaper stage: text that keeps its size as seen', () => {
    it.each([
        [1920, 1080, 1], [2560, 1440, 4 / 3], [3840, 2160, 2], [5120, 1440, 4 / 3], [3440, 1440, 4 / 3], [2160, 3840, 2],
        [1440, 900, 1], [1512, 982, 1], [1024, 1366, 1], [390, 844, 1], [844, 390, 1], [360, 800, 1],
    ])('%ix%i scales by %s', (w, h, s) => expect(screenScale(w, h)).toBeCloseTo(s, 5));
});

describe('the pixel budget: about 2560x1440, scaled up', () => {
    it('keeps the screen\'s own ratio within the budget', () => {
        expect(budgetRatio(1920, 1080, 1)).toBe(1);
        expect(budgetRatio(390, 844, 1.5)).toBe(1.5);
    });

    it.each([[1920, 1080, 2], [3840, 1080, 4 / 3], [2560, 1440, 2], [1180, 820, 2]])('caps %ix%i at ratio %s', (w, h, dpr) => {
        const r = budgetRatio(w, h, dpr);
        expect(r).toBeLessThanOrEqual(dpr);
        expect(w * r * h * r).toBeLessThanOrEqual(PIXEL_BUDGET + 1);
    });
});
