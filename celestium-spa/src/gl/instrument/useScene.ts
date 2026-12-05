// The Instrument's side of the sky it lies over: what it asks for (the stage), and what it reads back.
import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';

import type { SceneLink } from '../../pages/Landing';
import { parseGlParams } from '../../lib/glParams';
import { readSettings, resolveSettings } from '../../lib/glSettings';
import type { Place } from '../../lib/skyMySky';
import { DIAL_RING } from './model';
import type { SymbolKey } from './model';

const noop = () => {};
const storage = () => { try { return window.localStorage; } catch { return null; } };

// The Earth setting and the pin as the GPU sky has them; before it is up, the setting comes from the URL or storage,
// as the renderer will read it.
export function useSkySettings({ gl, up }: SceneLink): { mirrored: boolean; place: Place | null } {
    const [stored] = useState(() => resolveSettings(parseGlParams(window.location.search), readSettings(storage())).mirror);
    const subscribe = useCallback((changed: () => void) => (up ? gl.current?.subscribe(changed) ?? noop : noop), [gl, up]);
    const mirrored = useSyncExternalStore(subscribe, () => (up ? gl.current?.getUi().mirror ?? stored : stored));
    const place = useSyncExternalStore(subscribe, () => (up ? gl.current?.getUi().place ?? null : null));
    return { mirrored, place };
}

// Asks the sky to hold on the layer's dial: the ring where the flat dial has it, giving way to the layer's text
// (the [data-clear] blocks). Asked again whenever those move; given back when the layer goes.
export function useStage(
    stage: SceneLink['stage'], page: RefObject<HTMLElement | null>, dial: RefObject<HTMLElement | null>,
    { arc, countdown, focus, latitude, longitude, layout }: { arc: number | null; countdown: string | null; focus: SymbolKey | null; latitude: number | null; longitude: number | null; layout: string },
): void {
    useLayoutEffect(() => {
        const root = page.current, box = dial.current;
        if (!root || !box) return;
        const publish = () => {
            // The wallpaper's page is scaled up (lib/wallpaperStage.ts) and the renderer works in its stage px.
            const k = root.dataset.wallpaper ? root.getBoundingClientRect().width / root.offsetWidth || 1 : 1;
            const r = box.getBoundingClientRect();
            stage({
                ring: { cx: (r.left + r.width / 2) / k, cy: (r.top + r.height / 2) / k, r: (Math.min(r.width, r.height) * DIAL_RING) / 600 / k },
                rects: [...root.querySelectorAll('[data-clear]')].map(el => el.getBoundingClientRect())
                    .filter(c => c.width > 0 && c.height > 0)
                    .map(c => ({ x0: c.left / k, y0: c.top / k, x1: c.right / k, y1: c.bottom / k })),
                arc, countdown, focus,
                pin: latitude === null || longitude === null ? null : { lat: latitude, lon: longitude },
            });
        };
        // The observer reports every observed box once, after the browser's own layout: asking here as well would force
        // a layout inside the commit that mounts the page.
        const observer = new ResizeObserver(publish);
        observer.observe(box);
        root.querySelectorAll('[data-clear]').forEach(el => observer.observe(el));
        window.addEventListener('resize', publish);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', publish);
        };
    }, [stage, page, dial, arc, countdown, focus, latitude, longitude, layout]);

    useEffect(() => () => stage(null), [stage]);
}
