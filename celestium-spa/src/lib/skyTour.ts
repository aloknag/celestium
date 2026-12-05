// The auto tour: when nobody has touched the GPU landing for a while it moves the view Float, Stand, Dial and
// keeps looping, so a screen left on a desk shows the Earth from all three sides. Any input stops it at once and
// leaves the camera where it is; it never runs under reduced motion, in a hidden tab, with the Menu open, or while
// time is scrubbed, held or paused. My Sky and System are never part of it: it neither goes there nor leaves them. Pure: the renderer
// feeds it the facts each frame and does what it says.
import type { FrameMode } from './glParams';

export const TOUR_IDLE_MS = 12000;      // quiet this long (after the ignition) before the first move
export const TOUR_DWELL_MS = 9000;      // about this long on each view
export const TOUR_ORDER: readonly FrameMode[] = ['float', 'stand', 'dial'];
const MAX_FRAME_MS = 1000;              // a stalled frame is not a second of calm

export interface TourTiming { idleMs: number; dwellMs: number }
const DEFAULT_TIMING: TourTiming = { idleMs: TOUR_IDLE_MS, dwellMs: TOUR_DWELL_MS };

export interface TourState {
    idleMs: number;                     // quiet time so far
    running: boolean;
    dwellMs: number;                    // time on the current view of the tour
}
export const initialTour: TourState = { idleMs: 0, running: false, dwellMs: 0 };

export interface TourInput {
    enabled: boolean;                   // the Menu's Auto tour switch (after ?tour= and ?frame=)
    reduced: boolean;                   // prefers-reduced-motion
    hidden: boolean;                    // the tab is in the background
    menuOpen: boolean;
    timeAway: boolean;                  // scrubbed, held by the keys, or paused
    ready: boolean;                     // the GPU scene is on screen and the ignition is over
    touched: boolean;                   // pointer, touch, wheel or key input since the last frame
    frame: FrameMode;                   // the view the camera is in (or heading for)
}

export const nextFrame = (f: FrameMode): FrameMode => TOUR_ORDER[(TOUR_ORDER.indexOf(f) + 1) % TOUR_ORDER.length];

// go is the view to move to this frame, or null.
export function stepTour(s: TourState, i: TourInput, dtMs: number, timing: TourTiming = DEFAULT_TIMING): { state: TourState; go: FrameMode | null } {
    if (!i.enabled || i.reduced || i.hidden || i.menuOpen || i.timeAway || !i.ready || i.touched || i.frame === 'mysky' || i.frame === 'system') return { state: initialTour, go: null };
    const dt = Math.min(dtMs, MAX_FRAME_MS);
    if (!s.running) {
        const idleMs = s.idleMs + dt;
        if (idleMs < timing.idleMs) return { state: { ...s, idleMs }, go: null };
        return { state: { idleMs, running: true, dwellMs: 0 }, go: nextFrame(i.frame) };
    }
    const dwellMs = s.dwellMs + dt;
    if (dwellMs < timing.dwellMs) return { state: { ...s, dwellMs }, go: null };
    return { state: { ...s, dwellMs: 0 }, go: nextFrame(i.frame) };
}
