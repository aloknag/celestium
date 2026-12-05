// ?wallpaper=1: the views take turns on their own (lib/skyShuffle's order, every ?every= seconds) while the GPU sky is
// the picture; the 2D fallback stays as it is. The Instrument is its route, which keeps the query, so a reload (a new
// version, say) comes back as a wallpaper; the other views are the renderer's frames. The renderer starts on the first.
// On the sky views the wallpaper's own words lie over them (gl/wallpaperOverlay.tsx).
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { parseGlParams } from '../lib/glParams';
import type { SkySnapshot } from '../lib/sky';
import type { WallpaperScreenInfo } from '../lib/wallpaperKit';
import type { SceneLink } from '../pages/Landing';
import { WALLPAPER_CREDIT } from './wallpaperCredit';
import { currentView, nextView } from './wallpaperOrder';
import { WallpaperOverlay } from './wallpaperOverlay';
import { useWallpaperScreen } from './wallpaperScreen';

// While it is a wallpaper: the page may reach under a phone's notch (the layout keeps the words out of it), no touch
// zooms or pans it (inert alone does not stop the browser's own gestures), and its manifest asks Add to Home Screen for
// a full screen in any orientation (public/wallpaper.webmanifest has no start_url, so the home screen keeps this
// address). Put back when the wallpaper goes.
function useWallpaperPage(): void {
    useEffect(() => {
        const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
        const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
        const content = viewport?.content, href = manifest?.getAttribute('href');
        const html = document.documentElement.style, touch = html.touchAction, over = html.overscrollBehavior;
        html.touchAction = 'none';
        html.overscrollBehavior = 'none';
        if (viewport) viewport.content = `${content}, viewport-fit=cover`;
        manifest?.setAttribute('href', `${import.meta.env.BASE_URL}wallpaper.webmanifest`);
        window.dispatchEvent(new Event('resize'));                   // the notch's margins are readable now: lay out again
        return () => {
            if (viewport && content !== undefined) viewport.content = content;
            if (href) manifest?.setAttribute('href', href);
            html.touchAction = touch;
            html.overscrollBehavior = over;
        };
    }, []);
}

// A wallpaper runs for days: every few hours it asks its service worker for a newer version. One found this long after
// the load takes over and reloads the page (registerSW in main.tsx); the address is kept, so it comes back a wallpaper.
// registerSW hears of no more versions after one that failed to install (workbox-window stops listening), so a takeover
// reloads from here too; not the first one, which only starts to control a first visit. Without a service worker (plain
// http, some webviews) nothing is checked.
const CHECK_MS = 3 * 60 * 60_000;

function useStayCurrent(): void {
    useEffect(() => {
        const sw = navigator.serviceWorker;
        if (!sw) return;
        let controlled = sw.controller !== null;
        const takeover = () => { if (controlled) window.location.reload(); controlled = true; };
        sw.addEventListener('controllerchange', takeover);
        const timer = setInterval(() => { sw.getRegistration().then(r => r?.update()).catch(() => undefined); }, CHECK_MS);   // offline: next time
        return () => { clearInterval(timer); sw.removeEventListener('controllerchange', takeover); };
    }, []);
}

export function Wallpaper({ scene, snapshot, onScreen }: { scene: SceneLink; snapshot: SkySnapshot | null; onScreen: (screen: WallpaperScreenInfo) => void }): ReactElement | null {
    const [{ enabled, everyMs, views, safe }] = useState(() => parseGlParams(window.location.search));
    const [view, setView] = useState(() => currentView(views));
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    const { gl, up } = scene;
    useWallpaperPage();
    useStayCurrent();

    // The Instrument (in its own chunk) lays itself out by the screen too.
    const screen = useWallpaperScreen(safe);
    useEffect(() => {
        if (screen) onScreen({ insets: screen.insets, compact: screen.layout.compact, credit: WALLPAPER_CREDIT });
    }, [screen, onScreen]);

    useEffect(() => {
        if (!up || views.length < 2) return;
        const timer = setInterval(() => { if (!document.hidden) setView(nextView(views)); }, everyMs);
        return () => clearInterval(timer);
    }, [up, everyMs, views]);

    // Replaced, never pushed: days of turns must not pile up in the history. Leaving the Instrument, its layer gives the
    // sky back as it goes; only then (the next run, on the new path) is the frame set. With ?gl=0 there is one view.
    useEffect(() => {
        if (!enabled) return;
        const onInstrument = pathname === '/cosmos';
        if (view === 'instrument') {
            if (!onInstrument) navigate(`/cosmos${search}`, { replace: true });
        } else if (onInstrument) {
            navigate(`/${search}`, { replace: true });
        } else if (up) {
            gl.current?.setFrame(view);
        }
    }, [enabled, view, pathname, search, up, gl, navigate]);

    return pathname === '/cosmos' || !screen ? null : <WallpaperOverlay snapshot={snapshot} layout={screen.layout} pictures={up} />;
}
