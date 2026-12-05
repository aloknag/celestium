import { describe, expect, it } from 'vitest';
import { combineInsets, NO_INSETS, screenInsets, wallpaperLayout } from './wallpaperLayout';
import type { Insets, ScreenFacts } from './wallpaperLayout';
import { rectsOverlap } from './skyOverlayModel';
import type { Rect } from './skyOverlayModel';

const facts = (o: Partial<ScreenFacts> = {}): ScreenFacts => ({
    innerWidth: 1920, innerHeight: 1080, width: 1920, height: 1080, availWidth: 1920, availHeight: 1080, availLeft: 0, availTop: 0, screenX: 0, screenY: 0, ...o,
});

describe('what the taskbar, menu bar and Dock cover', () => {
    it('keeps the Windows taskbar clear when the page covers the screen', () => {
        expect(screenInsets(facts({ availHeight: 1032 }))).toEqual({ top: 0, right: 0, bottom: 48, left: 0 });
        expect(screenInsets(facts({ availHeight: 1032, availTop: 48 }))).toEqual({ top: 48, right: 0, bottom: 0, left: 0 });
        expect(screenInsets(facts({ availWidth: 1858, availLeft: 62 }))).toEqual({ top: 0, right: 0, bottom: 0, left: 62 });
    });

    it('keeps the macOS menu bar and Dock clear', () => {
        const mac = facts({ innerWidth: 1512, innerHeight: 982, width: 1512, height: 982, availWidth: 1512, availHeight: 880, availTop: 38 });
        expect(screenInsets(mac)).toEqual({ top: 38, right: 0, bottom: 64, left: 0 });
    });

    it('reads the second monitor by where the window is', () => {
        expect(screenInsets(facts({ screenX: 1920, availLeft: 1920, availHeight: 1040 }))).toEqual({ top: 0, right: 0, bottom: 40, left: 0 });
        expect(screenInsets(facts({ screenX: 1920, availLeft: 1982, availWidth: 1858 }))).toEqual({ top: 0, right: 0, bottom: 0, left: 62 });
    });

    it('takes nothing for a window that does not cover the screen', () => {
        expect(screenInsets(facts({ innerHeight: 950, availHeight: 1032 }))).toEqual(NO_INSETS);
        expect(screenInsets(facts({ innerWidth: 1200, availHeight: 1032 }))).toEqual(NO_INSETS);
    });

    it('takes the larger of the screen and the notch on each side, and ?safe= over both', () => {
        const notch: Insets = { top: 47, right: 0, bottom: 34, left: 0 };
        expect(combineInsets({ top: 25, right: 0, bottom: 48, left: 0 }, notch, null)).toEqual({ top: 47, right: 0, bottom: 48, left: 0 });
        expect(combineInsets({ top: 25, right: 0, bottom: 48, left: 0 }, notch, { top: 0, right: 80, bottom: 0, left: 0 })).toEqual({ top: 0, right: 80, bottom: 0, left: 0 });
    });
});

// The screens of the addendum, in stage px (the page scaled to a ~1080 px short side), with a taskbar and a notch.
const SCREENS: Array<[number, number, Insets]> = [
    [1920, 1080, NO_INSETS], [3840, 1080, NO_INSETS], [1440, 900, NO_INSETS], [1512, 982, { top: 38, right: 0, bottom: 64, left: 0 }],
    [820, 1180, NO_INSETS], [1180, 820, NO_INSETS], [1024, 1366, NO_INSETS], [1280, 800, { top: 0, right: 0, bottom: 48, left: 0 }],
    [390, 844, { top: 47, right: 0, bottom: 34, left: 0 }], [430, 932, NO_INSETS], [375, 667, NO_INSETS], [360, 800, NO_INSETS],
    [412, 915, NO_INSETS], [844, 390, { top: 0, right: 47, bottom: 21, left: 47 }], [320, 568, NO_INSETS],
];

const inside = (r: Rect, w: number, h: number, i: Insets) => r.x0 >= i.left && r.y0 >= i.top && r.x1 <= w - i.right + 0.5 && r.y1 <= h - i.bottom + 0.5 && r.x1 > r.x0 && r.y1 > r.y0;

describe('the wallpaper layout', () => {
    it.each(SCREENS)('%ix%i %o: every block inside the safe area, none over another', (w, h, insets) => {
        const l = wallpaperLayout(w, h, insets);
        const blocks = [l.readout, l.sentence, l.credit, ...(l.note ? [l.note] : [])];
        for (const r of blocks) expect(inside(r, w, h, insets), JSON.stringify(r)).toBe(true);
        for (let a = 0; a < blocks.length; a++) for (let b = a + 1; b < blocks.length; b++) expect(rectsOverlap(blocks[a], blocks[b]), `${a} over ${b}`).toBe(false);
        expect(l.system.x1 - l.system.x0).toBeGreaterThan(200);
        expect(l.system.y1 - l.system.y0).toBeGreaterThan(150);
    });

    it('shows the full set on large screens and only the glanceable on phones, short and narrow ones', () => {
        for (const [w, h] of [[1920, 1080], [820, 1180], [1180, 820], [1024, 1366]]) {
            expect(wallpaperLayout(w, h, NO_INSETS).compact).toBe(false);
            expect(wallpaperLayout(w, h, NO_INSETS).note).not.toBeNull();
        }
        for (const [w, h] of [[390, 844], [844, 390], [700, 900], [1920, 450]]) {
            expect(wallpaperLayout(w, h, NO_INSETS).compact).toBe(true);
            expect(wallpaperLayout(w, h, NO_INSETS).note).toBeNull();
        }
        expect(wallpaperLayout(850, 900, { top: 0, right: 60, bottom: 0, left: 60 }).compact).toBe(true);   // narrow once the sides are taken
    });

    it('marks each unsafe side as covered, so names and the ring keep out', () => {
        expect(wallpaperLayout(1920, 1080, { top: 25, right: 0, bottom: 48, left: 0 }).strips).toEqual([
            { x0: 0, y0: 0, x1: 1920, y1: 25 }, { x0: 0, y0: 1032, x1: 1920, y1: 1080 },
        ]);
        expect(wallpaperLayout(1920, 1080, NO_INSETS).strips).toEqual([]);
    });

    it('keeps the clock large on phones', () => {
        for (const [w, h] of [[360, 800], [390, 844], [844, 390]]) {
            const l = wallpaperLayout(w, h, NO_INSETS);
            expect(l.clockPx).toBeGreaterThanOrEqual(34);
            expect(l.sentencePx).toBeGreaterThanOrEqual(13);
        }
    });
});
