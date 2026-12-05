// The wallpaper's current view, shared by the renderer (which starts on it) and the component that moves on
// (gl/Wallpaper.tsx). One order per page load, drawn by lib/skyShuffle.
import type { WallpaperView } from '../lib/glParams';
import { drawShuffled, emptyBag } from '../lib/skyShuffle';

let bag = emptyBag<WallpaperView>();

export function nextView(views: readonly WallpaperView[]): WallpaperView {
    const drawn = drawShuffled(bag, views);
    bag = drawn.bag;
    return drawn.item;
}

export const currentView = (views: readonly WallpaperView[]): WallpaperView => bag.last ?? nextView(views);
