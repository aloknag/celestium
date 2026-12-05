// Where the wallpaper puts its words, in stage px (lib/wallpaperStage.ts), for the page and for the framing alike: the
// DOM is laid out from these rects (gl/wallpaperOverlay.tsx) and the GPU scene keeps clear of them
// (lib/skyOverlayModel.ts), so the two cannot drift apart. Large screens show everything the sky page shows; phones and
// short or narrow screens only what reads at a glance (the clock and the sentence).
import { SPEC } from './skyLayout';
import type { Rect } from './skyOverlayModel';

export interface Insets { top: number; right: number; bottom: number; left: number }
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

// What the browser says about the screen and the window, CSS px.
export interface ScreenFacts {
    innerWidth: number; innerHeight: number;
    width: number; height: number;                  // the screen
    availWidth: number; availHeight: number; availLeft: number; availTop: number;   // what windows get: no taskbar, menu bar or Dock
    screenX: number; screenY: number;               // where the window is
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// A page that covers its whole screen (a wallpaper, a full-screen window) runs under the taskbar, the menu bar and the
// Dock: what windows do not get is the margin to keep. A smaller window has nothing over it.
export function screenInsets(f: ScreenFacts): Insets {
    if (f.innerWidth < f.width - 2 || f.innerHeight < f.height - 2) return NO_INSETS;
    const tall = Math.max(0, f.height - f.availHeight), wide = Math.max(0, f.width - f.availWidth);
    const top = clamp(f.availTop - f.screenY, 0, tall), left = clamp(f.availLeft - f.screenX, 0, wide);
    return { top, right: wide - left, bottom: tall - top, left };
}

// ?safe= says it all; otherwise the larger of the screen's and the device's notch (env(safe-area-inset-*)) on each side.
export function combineInsets(screen: Insets, notch: Insets, override: Insets | null): Insets {
    if (override) return override;
    const side = (k: keyof Insets) => Math.max(screen[k], notch[k]);
    return { top: side('top'), right: side('right'), bottom: side('bottom'), left: side('left') };
}

export interface WallpaperLayout {
    compact: boolean;               // phones and short or narrow screens: the glanceable set
    readout: Rect;                  // the clock (and, large, the wordmark, ρ and date)
    sentence: Rect;
    credit: Rect;                   // the pictures' credit line (gl/credits.ts)
    note: Rect | null;              // My Sky's and System's words (large screens)
    system: Rect;                   // what System may fill
    strips: Rect[];                 // the unsafe margins: names and the ring keep out of them
    clockPx: number;
    sentencePx: number;
    centred: boolean;               // the readout's words are centred (a phone)
}

export function wallpaperLayout(w: number, h: number, insets: Insets): WallpaperLayout {
    const x0 = insets.left, y0 = insets.top, x1 = w - insets.right, y1 = h - insets.bottom;
    const sw = x1 - x0, sh = y1 - y0, cx = (x0 + x1) / 2;
    const strips: Rect[] = [
        ...(insets.top > 0 ? [{ x0: 0, y0: 0, x1: w, y1: y0 }] : []),
        ...(insets.bottom > 0 ? [{ x0: 0, y0: y1, x1: w, y1: h }] : []),
        ...(insets.left > 0 ? [{ x0: 0, y0: 0, x1: x0, y1: h }] : []),
        ...(insets.right > 0 ? [{ x0: x1, y0: 0, x1: w, y1: h }] : []),
    ];
    const compact = sw < SPEC.desktopMinW || sh < SPEC.shortMaxH;
    if (compact) {
        const clockPx = Math.round(clamp(Math.min(sw, sh) * 0.12, 34, 52));
        const sentencePx = sw < 380 ? 13 : 15;
        // the clock where the page's own layout has it: centred on a phone, top-left on a short, wide one
        const rw = Math.min(260, sw - 32), left = sw < SPEC.desktopMinW ? cx - rw / 2 : x0 + 20;
        const readout = { x0: left, y0: y0 + 10, x1: left + rw, y1: y0 + 10 + Math.ceil(clockPx * 1.25) };     // the digits' line is a quarter taller
        const width = Math.min(560, sw - 24), lines = width < 480 ? 3 : 2, bottom = y1 - 32;
        const sentence = { x0: cx - width / 2, y0: bottom - Math.ceil(lines * sentencePx * 1.7), x1: cx + width / 2, y1: bottom };
        const credit = { x0: x0 + 12, y0: y1 - 28, x1: x1 - 12, y1: y1 - 4 };
        const system = { x0: x0 + 4, y0: readout.y1 + 6, x1: x1 - 4, y1: sentence.y0 - 6 };
        return { compact, readout, sentence, credit, note: null, system, strips, clockPx, sentencePx, centred: sw < SPEC.desktopMinW };
    }
    const readout = { x0: x0 + 24, y0: y0 + 20, x1: x0 + 296, y1: y0 + 170 };
    const note = { x0: x0 + 28, y0: y1 - 58, x1: x0 + 28 + 300, y1: y1 - 28 };      // the longest line of words is about 285 px
    // the sentence beside the view's words where there is room for both, else above them
    const beside = sw - 2 * (note.x1 - x0 + 16);
    const width = beside >= 420 ? Math.min(680, beside) : Math.min(680, 0.92 * sw);
    const bottom = beside >= 420 ? y1 - 28 : note.y0 - 12;
    const sentence = { x0: cx - width / 2, y0: bottom - 55, x1: cx + width / 2, y1: bottom };
    const credit = { x0: x1 - 28 - 270, y0: y1 - 56, x1: x1 - 28, y1: y1 - 28 };     // bottom right, where the page has its controls
    const system = { x0: x0 + 4, y0: sw < 1100 ? readout.y1 + 8 : y0 + 16, x1: x1 - 4, y1: Math.min(note.y0, sentence.y0, y1 - 100) - 4 };
    return { compact, readout, sentence, credit, note, system, strips, clockPx: 52, sentencePx: 16, centred: false };
}
