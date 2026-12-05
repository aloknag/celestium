import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { distanceToRects, glareDim, mySkyNoteRect, overlayClass, overlayRects, rectsOverlap, pointInRects, setWallpaperOverlay } from './skyOverlayModel';
import { wallpaperLayout } from './wallpaperLayout';

const SIZES: Array<[number, number]> = [[320, 568], [390, 844], [768, 1024], [1280, 800], [1366, 768], [1920, 1080], [844, 390]];

describe('overlayClass', () => {
    it('matches the overlay breakpoints: phones under 768, short windows under 480 tall', () => {
        expect(overlayClass(390, 844)).toBe('phone');
        expect(overlayClass(320, 568)).toBe('phone');
        expect(overlayClass(768, 1024)).toBe('desktop');
        expect(overlayClass(1280, 800)).toBe('desktop');
        expect(overlayClass(844, 390)).toBe('short');
    });
});

describe('overlayRects', () => {
    it.each(SIZES)('%ix%i: every rect is on screen and non-empty', (w, h) => {
        const rects = overlayRects(w, h);
        expect(rects.length).toBeGreaterThanOrEqual(3);
        for (const r of rects) {
            expect(r.x1).toBeGreaterThan(r.x0);
            expect(r.y1).toBeGreaterThan(r.y0);
            expect(r.x0).toBeGreaterThanOrEqual(0);
            expect(r.y0).toBeGreaterThanOrEqual(0);
            expect(r.x1).toBeLessThanOrEqual(w + 0.5);
            expect(r.y1).toBeLessThanOrEqual(h + 0.5);
        }
    });

    it('desktop: readout top-left, menu top-right, sentence centred at the bottom, controls bottom-right', () => {
        const [readout, menu, sentence, controls] = overlayRects(1280, 800);
        expect(readout.x0).toBeLessThan(40);
        expect(readout.y0).toBeLessThan(30);
        expect(menu.x1).toBeGreaterThan(1200);
        expect(menu.y0).toBeLessThan(30);
        expect((sentence.x0 + sentence.x1) / 2).toBeCloseTo(640, 0);
        expect(sentence.y1).toBeGreaterThan(740);
        expect(controls.x1).toBeGreaterThan(1200);
        expect(controls.y1).toBeGreaterThan(740);
    });

    it('short windows have no sentence and no controls', () => {
        expect(overlayRects(844, 390).length).toBeLessThan(overlayRects(1280, 800).length);
    });
});

describe("My Sky's line of words", () => {
    it.each(SIZES)('%ix%i: is on screen, above the chips and clear of every other block', (w, h) => {
        const note = mySkyNoteRect(w, h), rects = overlayRects(w, h);
        expect(note.x0).toBeGreaterThanOrEqual(0);
        expect(note.x1).toBeLessThanOrEqual(w);
        expect(note.y0).toBeGreaterThanOrEqual(0);
        expect(note.y1).toBeLessThanOrEqual(rects[rects.length - 1].y0);         // the chips are last
        for (const r of rects) expect(rectsOverlap(note, r)).toBe(false);
    });
});

describe('geometry helpers', () => {
    const r = { x0: 10, y0: 10, x1: 20, y1: 20 };
    it('pointInRects honours a margin', () => {
        expect(pointInRects(15, 15, [r], 0)).toBe(true);
        expect(pointInRects(22, 15, [r], 0)).toBe(false);
        expect(pointInRects(22, 15, [r], 3)).toBe(true);
    });
    it('rectsOverlap', () => {
        expect(rectsOverlap(r, { x0: 18, y0: 18, x1: 30, y1: 30 })).toBe(true);
        expect(rectsOverlap(r, { x0: 21, y0: 0, x1: 30, y1: 30 })).toBe(false);
    });
});

describe('distanceToRects and glareDim: the Sun dims when its glow would sit on text', () => {
    const rs = [{ x0: 100, y0: 100, x1: 200, y1: 150 }, { x0: 400, y0: 100, x1: 500, y1: 150 }];
    it('is zero inside a rectangle and the straight distance outside it', () => {
        expect(distanceToRects(150, 120, rs)).toBe(0);
        expect(distanceToRects(60, 120, rs)).toBe(40);
        expect(distanceToRects(150, 190, rs)).toBe(40);
        expect(distanceToRects(230, 190, rs)).toBeCloseTo(50, 9);          // 30 right and 40 below the corner
    });
    it('takes the nearest rectangle', () => {
        expect(distanceToRects(380, 120, rs)).toBe(20);
    });
    it('no rectangles: infinitely far', () => {
        expect(distanceToRects(0, 0, [])).toBe(Infinity);
    });
    it('glareDim: full strength beyond the glow radius, a floor on the text', () => {
        expect(glareDim(200, 80)).toBe(1);
        expect(glareDim(80, 80)).toBe(1);
        expect(glareDim(0, 80)).toBeCloseTo(0.4, 9);
        expect(glareDim(40, 80)).toBeGreaterThan(0.4);
        expect(glareDim(40, 80)).toBeLessThan(1);
        expect(glareDim(Infinity, 80)).toBe(1);
    });
});

describe('the wallpaper’s layout as the model', () => {
    const layout = wallpaperLayout(1920, 1080, { top: 25, right: 0, bottom: 48, left: 0 });
    beforeAll(() => setWallpaperOverlay(layout));
    afterAll(() => setWallpaperOverlay(null));

    it('is the words it lays out (the sentence third, as the sheet has it) and the unsafe margins', () => {
        const rects = overlayRects(1920, 1080);
        expect(rects[0]).toEqual(layout.readout);
        expect(rects[2]).toEqual(layout.sentence);
        expect(rects[3]).toEqual(layout.credit);
        expect(rects.slice(4)).toEqual(layout.strips);
        expect(rects[1].x1 - rects[1].x0).toBe(0);                       // no Menu: nothing there, and nothing reaches it
        expect(distanceToRects(960, 540, [rects[1]])).toBeGreaterThan(1e5);
        expect(mySkyNoteRect(1920, 1080)).toEqual(layout.note);
    });
});
