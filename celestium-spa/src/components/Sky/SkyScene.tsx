import { useEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import { drawSky } from './drawSky';
import type { SkyFrame } from './drawSky';
import { dayFraction, meridianLongitude, skyAt } from '../../lib/sky';
import { memoByTime } from '../../lib/skyMemo';
import { dialLayout } from '../../lib/skyLayout';
import type { SkySnapshot } from '../../lib/sky';
import { FROZEN_MODES, stepModelTime } from '../../lib/skyClock';
import type { SkyMode } from '../../lib/skyClock';
import { buildStarfield, starCount } from '../../lib/starfield';
import type { Starfield } from '../../lib/starfield';
import { parseGlParams } from '../../lib/glParams';
import { frameDue, WALLPAPER_FRAME_MS } from '../../lib/skyPacer';
import type { WallpaperKit } from '../../lib/wallpaperKit';
import { budgetRatio, screenScale } from '../../lib/wallpaperStage';
import type { GlHandle } from '../../gl';
import type { Stage } from '../../gl/stage';
import type { MutableRefObject } from 'react';

interface SkySceneProps {
    mode: SkyMode;
    reduced: boolean;
    onSnapshot: (s: SkySnapshot) => void;
    glControl?: MutableRefObject<GlHandle | null>;   // the frame chips talk to the GPU landing through this
    instrument?: boolean;                            // the Instrument lies over the sky: now only, no 2D sky, no snapshots
    stageRef?: MutableRefObject<Stage | null>;       // what the Instrument asked the GPU sky for
    onGl?: (up: boolean) => void;                    // the GPU sky became the picture, or gave up
}

const SEED = 1;
const MAX_VIEW = { w: 2560, h: 1440 }; // the field is generated once at this size, then trimmed
const SNAPSHOT_MS = 125;               // overlay refresh, ~8 Hz
const BLEND_S = 0.6;                   // wheel eases back to live after a frozen mode
const DIP_MS = 400;                    // GPU hand-over: ring, bodies and labels fade out, the stars stay

const norm360 = (x: number) => ((x % 360) + 360) % 360;
const arc = (a: number, b: number) => ((b - a + 540) % 360) - 180; // signed shortest arc a→b
const smooth = (t: number) => t * t * (3 - 2 * t);

// Owns the canvas, its sizing, the model clock and the single rAF loop. The loop
// never touches React state: the overlay gets a throttled snapshot instead.
export function SkyScene({ mode, reduced, onSnapshot, glControl, instrument = false, stageRef, onGl }: SkySceneProps): ReactElement {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const glCanvasRef = useRef<HTMLCanvasElement>(null);
    const glParams = useMemo(() => parseGlParams(window.location.search), []);
    const modeRef = useRef(mode);
    const reducedRef = useRef(reduced);
    const snapRef = useRef(onSnapshot);
    const instrumentRef = useRef(instrument);
    const fullField = useMemo(() => buildStarfield(SEED, starCount(MAX_VIEW.w, MAX_VIEW.h)), []);

    useEffect(() => { modeRef.current = mode; }, [mode]);
    useEffect(() => { reducedRef.current = reduced; }, [reduced]);
    useEffect(() => { snapRef.current = onSnapshot; }, [onSnapshot]);
    useEffect(() => { instrumentRef.current = instrument; }, [instrument]);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;

        // GPU landing (only with ?gl=1): Canvas 2D paints first and stays the fallback. Once the lazy
        // renderer reports ready, the 2D ring, bodies and labels dip out (the stars stay), then the GPU
        // canvas fades in over them. Two different compositions are never cross-dissolved.
        let gl: GlHandle | null = null;
        let glState: 'off' | 'loading' | 'dip' | 'on' | 'failed' = glParams.enabled ? 'loading' : 'off';
        let glStarted = false;
        let dipAt = 0;
        let disposed = false;
        const glCanvas = glCanvasRef.current;
        const fixedMs = glParams.enabled ? glParams.fixedMs : null;   // ?t= freezes model time for deterministic stills
        let kit: WallpaperKit | undefined;                            // ?wallpaper=1: its own chunk (lib/wallpaperKit.ts)
        let cancelRetry: (() => void) | undefined;
        const fallback = (reason: string, slow = false) => {
            glState = 'failed';
            if (glCanvas) glCanvas.style.display = 'none';
            gl?.dispose();
            gl = null;
            if (glControl) glControl.current = null;
            onGl?.(false);
            console.info(`Sky: GPU renderer off (${reason}), using Canvas 2D`);
            // A wallpaper runs for days: after a slow moment it tries the GPU sky again (lib/wallpaperRetry.ts).
            if (slow && kit) cancelRetry = kit.retryLater(() => {
                glState = 'loading';
                glStarted = false;
                if (glCanvas) Object.assign(glCanvas.style, { display: '', opacity: '' });
            });
        };
        const startGl = async () => {
            if (!glCanvas) return;
            try {
                const [{ createGlRenderer }, loaded] = await Promise.all([import('../../gl'), glParams.wallpaper ? import('../../gl/wallpaper').then(m => m.wallpaperKit) : undefined]);
                if (disposed) return;
                kit = loaded;
                const handle = await createGlRenderer({
                    canvas: glCanvas,
                    host: glCanvas.parentElement ?? document.body,
                    params: glParams,
                    wallpaper: kit,
                    onFallback: fallback,
                    onReady: () => { if (glState === 'loading') { glState = 'dip'; dipAt = performance.now(); } },
                });
                if (!handle) return;
                if (disposed || glState === 'failed') { handle.dispose(); return; }
                gl = handle;
                if (glControl) glControl.current = handle;
                gl.resize(w, h, ratio());
                if (stageRef?.current) gl.setStage(stageRef.current);
            } catch (e) {
                console.warn('Sky: GPU renderer failed to load', e);
                fallback('import-failed');
            }
        };

        let w = 1, h = 1;
        let field: Starfield = { stars: [], haze: [] };
        let layout = { cx: 0, cy: 0, rz: 0 };                                          // dial centre and radius
        let lastDraw: Omit<SkyFrame, 'starfield' | 'cx' | 'cy' | 'rz'> | null = null;  // lets a resize repaint at once
        // The wallpaper's page is scaled up (lib/wallpaperStage.ts): measure it unscaled, and draw for its device pixels.
        const wallpaper = glParams.wallpaper;
        const ratio = () => (window.devicePixelRatio || 1) * (wallpaper ? screenScale(window.innerWidth, window.innerHeight) : 1);
        const resize = () => {
            const rect = wallpaper ? { width: canvas.offsetWidth, height: canvas.offsetHeight } : canvas.getBoundingClientRect();
            w = Math.max(1, Math.round(rect.width));
            h = Math.max(1, Math.round(rect.height));
            const dpr = wallpaper ? budgetRatio(w, h, Math.min(ratio(), 2)) : Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            // prefix of the same field: a resize never re-rolls the stars
            const n = starCount(w, h);
            field = { stars: fullField.stars.slice(0, n), haze: fullField.haze.slice(0, Math.round(n * 0.7)) };
            layout = dialLayout(w, h);
            gl?.resize(w, h, ratio());
            // Resizing the bitmap clears it, and the next rAF runs after this frame is painted:
            // repaint now, or every resize (window drag, mobile address bar) flashes a blank frame.
            if (lastDraw) drawSky(ctx, { w, h }, { ...lastDraw, ...layout, starfield: field });
        };
        const ro = new ResizeObserver(resize);
        ro.observe(canvas);
        resize();
        // A wallpaper moved to another monitor: the window or the device ratio can change while its stage, which the
        // observer watches, keeps its size. Compared on each frame drawn (not every change fires an event).
        const windowNow = () => `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`;
        let windowSeen = windowNow();

        const capMs = glParams.wallpaper ? WALLPAPER_FRAME_MS : 0;                     // the wallpaper draws at most 30 a second
        const skyOnGpu = memoByTime(skyAt);                                            // once the GPU draws the sky, Sun and Moon are asked for only every quarter second
        let raf = 0;
        let last = performance.now();
        let modelMs = fixedMs ?? Date.now();
        let lastSnap = -Infinity;
        let wasFrozen = false;
        let pinned = { dayFrac: 0, meridianLon: 0 }; // wheel + clock while MONTH / YEAR
        let shown = { dayFrac: 0, meridianLon: 0 };  // what the previous frame displayed
        let blend = BLEND_S;                         // seconds into the ease back to live (BLEND_S = done)
        let blendFrom = 0;

        const frame = (ts: number) => {
            const dtMs = ts - last;
            if (!frameDue(dtMs, capMs)) { raf = requestAnimationFrame(frame); return; }
            last = ts;
            if (wallpaper && windowNow() !== windowSeen) { windowSeen = windowNow(); resize(); }
            const staged = instrumentRef.current;                  // the Instrument shows now, like its numbers
            const m = staged ? 'now' : modeRef.current;
            modelMs = stepModelTime(modelMs, dtMs, m, staged ? Date.now() : fixedMs ?? Date.now());
            const scrubMs = gl?.step(dtMs, modelMs) ?? 0;        // the user's turn of time (or a pause), on top of the one clock
            const date = new Date(modelMs + scrubMs);
            const sky = glState === 'on' ? skyOnGpu(date) : skyAt(date);
            const liveDay = dayFraction(date);
            const liveMeridian = meridianLongitude(sky.sunLon, liveDay);
            const frozen = FROZEN_MODES.has(m);

            if (frozen && !wasFrozen) pinned = { ...shown }; // hold the wheel where it was
            if (!frozen && wasFrozen) { blend = 0; blendFrom = pinned.meridianLon; }
            wasFrozen = frozen;

            let dayFrac: number;
            let meridianLon: number;
            if (frozen) {
                ({ dayFrac, meridianLon } = pinned);
            } else {
                dayFrac = liveDay;
                if (blend < BLEND_S) {
                    blend = Math.min(BLEND_S, blend + Math.min(dtMs, 100) / 1000);
                    meridianLon = norm360(blendFrom + arc(blendFrom, liveMeridian) * smooth(blend / BLEND_S));
                } else {
                    meridianLon = liveMeridian;
                }
            }
            shown = { dayFrac, meridianLon };

            lastDraw = {
                sky,
                meridianLon,
                showYou: !frozen,
                twinkleT: reducedRef.current ? 0 : ts / 1000,
            };
            // Under the Instrument its own flat dial is the picture until the GPU's is up: no 2D sky, and no dip.
            const hidden = staged ? 'hidden' : '';
            if (canvas.style.visibility !== hidden) canvas.style.visibility = hidden;
            if (staged && glState === 'dip' && stageRef?.current) {
                glState = 'on';
                if (glCanvas) glCanvas.style.opacity = '1';
                gl?.reveal();
                onGl?.(true);
            }
            if (!staged && glState !== 'on') {
                const dip = glState === 'dip' ? (reducedRef.current ? 1 : Math.min(1, (ts - dipAt) / DIP_MS)) : 0;
                const fade = glState === 'dip' ? 1 - dip * (2 - dip) : undefined;
                drawSky(ctx, { w, h }, { ...lastDraw, ...layout, starfield: field, ...(fade === undefined ? {} : { fade }) });
                if (glState === 'dip' && dip >= 1) {
                    glState = 'on';
                    if (glCanvas) glCanvas.style.opacity = '1';
                    gl?.reveal();
                    onGl?.(true);
                }
            }
            gl?.draw({ date, frozen, sky, tSec: ts / 1000, dtMs, reduced: reducedRef.current });
            if (glState === 'loading' && !glStarted) { glStarted = true; setTimeout(startGl, 0); } // after the first paint

            if (!staged && ts - lastSnap >= SNAPSHOT_MS) {
                lastSnap = ts;
                const paused = gl?.isPaused() ?? false;
                const simulated = (fixedMs !== null && !glParams.capture) || paused || (gl?.isScrubbed() ?? false);
                snapRef.current({ date, dayFrac, sky, meridianLon, frozen, ...(simulated ? { simulated: true } : {}), ...(paused ? { paused: true } : {}), ...(gl && glState === 'on' ? { glFrame: gl.frame() } : {}) });
            }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);

        return () => {
            disposed = true;
            cancelRetry?.();
            cancelAnimationFrame(raf);
            ro.disconnect();
            gl?.dispose();
            gl = null;
            if (glControl) glControl.current = null;
        };
    }, [fullField, glParams, glControl, stageRef, onGl]);

    return (
        <>
            <canvas
                ref={canvasRef}
                role="img"
                aria-label="Live model of the sky: Earth at the centre, the Sun and Moon orbiting it, the constellations wheeling past"
                className="absolute inset-0 h-full w-full"
            />
            {glParams.enabled && (
                <canvas ref={glCanvasRef} data-sky="gl" aria-hidden="true" className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-500" />
            )}
        </>
    );
}
