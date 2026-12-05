// What the wallpaper's own chunk (src/gl/wallpaper.ts, loaded only with ?wallpaper=1) hands to the parts that every
// visitor loads, so that they carry none of it: the renderer its first view and the screen's layout, the scene its retry
// of the GPU sky, the Instrument the margins, whether the screen is compact, and the pictures' credit. Types only.
import type { WallpaperView } from './glParams';
import type { Insets, WallpaperLayout } from './wallpaperLayout';

export interface WallpaperKit {
    start: (views: readonly WallpaperView[]) => WallpaperView;
    layout: (w: number, h: number, safe: Insets | null) => WallpaperLayout;
    retryLater: (restart: () => void) => () => void;     // after the watchdog; returns the cancel
}

export interface WallpaperScreenInfo {
    insets: Insets;             // stage px
    compact: boolean;
    credit: string;             // for the pictures, while they show
}
