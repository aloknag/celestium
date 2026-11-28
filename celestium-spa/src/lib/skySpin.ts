// The Earth's spin angle on the GPU landing. In MONTH and YEAR the 2D wheel is pinned, so the Earth must not
// strobe at hundreds of turns a second: it holds the angle it had, while the Sun and Moon walk along the
// ring. When the rhythm returns to live it eases to the true angle along the short arc, like the 2D wheel.
export const SPIN_EASE_MS = 600;

export interface SpinState {
    shown: number;          // sidereal angle the Earth is drawn at, degrees
    held: number | null;    // the angle it is pinned at, or the angle it is easing away from
    easeMs: number;
}

export const initialSpin = (deg: number): SpinState => ({ shown: deg, held: null, easeMs: 0 });

const arc = (a: number, b: number) => ((b - a + 540) % 360) - 180;
const smooth = (t: number) => t * t * (3 - 2 * t);

export function stepSpin(s: SpinState, liveDeg: number, frozen: boolean, dtMs: number, reduced: boolean): SpinState {
    if (frozen) {
        const held = s.held ?? s.shown;
        return { shown: held, held, easeMs: 0 };
    }
    if (s.held === null || reduced) return { shown: liveDeg, held: null, easeMs: 0 };
    const easeMs = s.easeMs + dtMs;
    if (easeMs >= SPIN_EASE_MS) return { shown: liveDeg, held: null, easeMs: 0 };
    return { shown: s.held + arc(s.held, liveDeg) * smooth(easeMs / SPIN_EASE_MS), held: s.held, easeMs };
}
