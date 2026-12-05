// Entry of the wallpaper's own chunk, loaded only with ?wallpaper=1 (lib/wallpaperKit.ts says who gets what).
import './gl.css';
import type { WallpaperKit } from '../lib/wallpaperKit';
import { retryLater } from './wallpaperAgain';
import { currentView } from './wallpaperOrder';
import { readWallpaperLayout } from './wallpaperScreen';

export { Wallpaper } from './wallpaperLayer';
export const wallpaperKit: WallpaperKit = { start: currentView, layout: readWallpaperLayout, retryLater };
