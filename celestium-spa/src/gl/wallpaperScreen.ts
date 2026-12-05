// The screen the wallpaper is on, read from the browser: what covers it (the taskbar, menu bar or Dock, and a phone's
// notch via env(safe-area-inset-*), which needs viewport-fit=cover: gl/Wallpaper.tsx sets it) and from that the layout,
// in stage px (lib/wallpaperStage.ts, lib/wallpaperLayout.ts).
import { useEffect, useState } from 'react';

import { combineInsets, screenInsets, wallpaperLayout } from '../lib/wallpaperLayout';
import type { Insets, WallpaperLayout } from '../lib/wallpaperLayout';
import { screenScale } from '../lib/wallpaperStage';

let probe: HTMLDivElement | null = null;

function notchInsets(): Insets {
    if (!probe) {
        probe = document.createElement('div');
        probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
        document.body.appendChild(probe);
    }
    const s = getComputedStyle(probe), px = (v: string) => parseFloat(v) || 0;
    return { top: px(s.paddingTop), right: px(s.paddingRight), bottom: px(s.paddingBottom), left: px(s.paddingLeft) };
}

function insetsPx(override: Insets | null): Insets {                  // CSS px of the window
    const sc = window.screen as Screen & { availLeft?: number; availTop?: number };
    return combineInsets(screenInsets({
        innerWidth: window.innerWidth, innerHeight: window.innerHeight, width: sc.width, height: sc.height,
        availWidth: sc.availWidth, availHeight: sc.availHeight, availLeft: sc.availLeft ?? 0, availTop: sc.availTop ?? 0,
        screenX: window.screenX, screenY: window.screenY,
    }), notchInsets(), override);
}

function stageInsets(override: Insets | null): Insets {
    const s = screenScale(window.innerWidth, window.innerHeight), i = insetsPx(override);
    return { top: i.top / s, right: i.right / s, bottom: i.bottom / s, left: i.left / s };
}

export const readWallpaperLayout = (w: number, h: number, override: Insets | null): WallpaperLayout => wallpaperLayout(w, h, stageInsets(override));

export interface WallpaperScreen { insets: Insets; layout: WallpaperLayout }

// The layout of this screen, read again on every resize (a rotation, another monitor). undefined: not a wallpaper (null).
export function useWallpaperScreen(safe: Insets | null | undefined): WallpaperScreen | null {
    const [screen, setScreen] = useState<WallpaperScreen | null>(() => (safe === undefined ? null : read(safe)));
    useEffect(() => {
        if (safe === undefined) return;
        const update = () => setScreen(read(safe));
        update();                                            // viewport-fit=cover may have come in since the first read
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, [safe]);
    return screen;
}

function read(safe: Insets | null): WallpaperScreen {
    const s = screenScale(window.innerWidth, window.innerHeight);
    const insets = stageInsets(safe);
    return { insets, layout: wallpaperLayout(window.innerWidth / s, window.innerHeight / s, insets) };
}
