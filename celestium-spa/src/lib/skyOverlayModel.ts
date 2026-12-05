// Where the DOM overlay actually puts its text and controls, in CSS px, modelled from SkyOverlay's
// Tailwind classes. The GPU scene is framed to keep clear of these rectangles (the central 60 % stays
// free of UI); scripts/capture/overlap.mjs checks this model against the real DOM rectangles, so a
// drift in the overlay CSS shows up there. Rect order: readout, menu, sentence, controls, frame chips.
import { phoneReadoutBottom, SPEC } from './skyLayout';
import type { WallpaperLayout } from './wallpaperLayout';

export interface Rect { x0: number; y0: number; x1: number; y1: number }
export type OverlayClass = 'phone' | 'desktop' | 'short';

export function overlayClass(w: number, h: number): OverlayClass {
    if (w < SPEC.desktopMinW) return 'phone';
    return h < SPEC.shortMaxH ? 'short' : 'desktop';
}

const CHIP_H = 34;
const CHIPS_W = 306;                 // the five frame chips and their gaps

// The wallpaper (?wallpaper=1) lays its words out itself (lib/wallpaperLayout.ts): while the renderer has set its layout,
// these rects are the model's, for the size it was made for. No Menu, chips or rhythm controls; the unsafe margins are
// covered. null: the sky page's own overlay.
let wallpaper: WallpaperLayout | null = null;
let version = 0;
export function setWallpaperOverlay(layout: WallpaperLayout | null): void { wallpaper = layout; version++; }
export const overlayVersion = (): number => version;       // part of the framing's cache keys: a new layout, new framings
const NOTHING: Rect = { x0: -1e6, y0: -1e6, x1: -1e6, y1: -1e6 };    // keeps the list's places; covers and reaches nothing
export const wallpaperOverlay = (): WallpaperLayout | null => wallpaper;

export function overlayRects(w: number, h: number): Rect[] {
    if (wallpaper) return [wallpaper.readout, NOTHING, wallpaper.sentence, wallpaper.credit, ...wallpaper.strips];
    const cls = overlayClass(w, h);
    if (cls === 'phone') {
        const half = Math.min(150, w / 2 - 16);
        const sentenceW = Math.min(680, w * 0.92);
        const sentenceTop = h - 26 - 3 * SPEC.sentence.linePhone - 2;
        return [
            { x0: w / 2 - half, y0: 20, x1: w / 2 + half, y1: phoneReadoutBottom(w) + 4 },                    // wordmark + readout
            { x0: w - 16 - 96, y0: 14, x1: w - 16, y1: 58 },                                                 // menu
            { x0: (w - sentenceW) / 2, y0: sentenceTop, x1: (w + sentenceW) / 2, y1: h - 26 },              // sentence (3 lines)
            { x0: w / 2 - CHIPS_W / 2, y0: sentenceTop - 8 - CHIP_H, x1: w / 2 + CHIPS_W / 2, y1: sentenceTop - 8 },   // frame chips
        ];
    }
    const readout: Rect = { x0: 24, y0: 20, x1: 296, y1: 168 };
    const menu: Rect = { x0: w - 24 - 98, y0: 18, x1: w - 24, y1: 62 };
    if (cls === 'short') {
        return [readout, menu, { x0: 28, y0: h - 8 - CHIP_H, x1: 28 + CHIPS_W, y1: h - 8 }];
    }
    const wide = w >= SPEC.wideMinW;
    const sentenceW = wide ? Math.min(680, w - 780) : Math.min(680, w * 0.92);
    const bottom = wide ? 26 : 104;
    return [
        readout,
        menu,
        { x0: (w - sentenceW) / 2, y0: h - bottom - 2 * SPEC.sentence.lineDesktop, x1: (w + sentenceW) / 2, y1: h - bottom }, // sentence (2 lines)
        { x0: w - 28 - 344, y0: h - 26 - 74, x1: w - 28, y1: h - 26 },                                                       // rhythm controls
        { x0: 28, y0: h - 26 - CHIP_H, x1: 28 + CHIPS_W, y1: h - 26 },                                                       // frame chips
    ];
}

// My Sky's line of words, above the chips (up to two lines): the CSS in src/gl/labels.ts.
export function mySkyNoteRect(w: number, h: number): Rect {
    if (wallpaper) return wallpaper.note ?? NOTHING;
    const phone = w < SPEC.desktopMinW, y1 = h - (h < SPEC.shortMaxH ? 48 : phone ? 142 : 68), width = Math.min(340, 0.92 * w);
    const x0 = phone ? (w - width) / 2 : 28;
    return { x0, y0: y1 - 30, x1: x0 + width, y1 };
}

export const pointInRects = (x: number, y: number, rects: Rect[], margin: number): boolean =>
    rects.some(r => x >= r.x0 - margin && x <= r.x1 + margin && y >= r.y0 - margin && y <= r.y1 + margin);

export const rectsOverlap = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

// Straight distance from a point to the nearest rectangle (0 inside one).
export function distanceToRects(x: number, y: number, rects: Rect[]): number {
    let best = Infinity;
    for (const r of rects) {
        const dx = Math.max(r.x0 - x, 0, x - r.x1), dy = Math.max(r.y0 - y, 0, y - r.y1);
        best = Math.min(best, Math.hypot(dx, dy));
    }
    return best;
}

// How much of its strength the Sun keeps when its glow (radius radiusPx) reaches text at distance distPx:
// all of it clear of the text, 40 % on top of it. The text stays readable and the Sun stays a Sun.
export function glareDim(distPx: number, radiusPx: number): number {
    const t = Math.min(1, Math.max(0, distPx / radiusPx));
    return 0.4 + 0.6 * t * t * (3 - 2 * t);
}
