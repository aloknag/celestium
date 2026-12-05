// Keyboard time travel on the GPU landing: Right turns time later and Left earlier. A tap is one visible step;
// holding the key waits the length of a keyboard's own repeat delay, then moves and keeps speeding up, so a
// minute and a month are both a few key presses away. Pure, so the feel is tested rather than guessed.
export const KEY_STEP_MS = 10 * 60e3;          // a tap: ten minutes of model time
export const KEY_REPEAT_DELAY_MS = 350;        // held this long before the key repeats
export const KEY_RATE_START = 20 * 60e3;       // model ms per real second just after the delay
export const KEY_RATE_MAX = 12 * 3600e3;       // the fastest: twelve hours per second
const GROWTH_PER_S = 2;                        // the rate doubles every second held
const MAX_FRAME_MS = 250;                      // a backgrounded tab hands back a huge frame: it moves a quarter second at most

export interface KeyHold { dir: -1 | 0 | 1; heldMs: number }
export const idleKeyHold: KeyHold = { dir: 0, heldMs: 0 };

// dir is the arrow held this frame (+1 Right, -1 Left, 0 none). Returns the new hold and the model time to add.
export function stepKeyHold(h: KeyHold, dir: -1 | 0 | 1, dtMs: number): { hold: KeyHold; dMs: number } {
    if (dir === 0) return { hold: idleKeyHold, dMs: 0 };
    if (dir !== h.dir) return { hold: { dir, heldMs: 0 }, dMs: dir * KEY_STEP_MS };
    const heldMs = h.heldMs + Math.min(dtMs, MAX_FRAME_MS);
    const t0 = Math.max(0, h.heldMs - KEY_REPEAT_DELAY_MS) / 1000;     // seconds past the delay at the start and end of this frame
    const t1 = Math.max(0, heldMs - KEY_REPEAT_DELAY_MS) / 1000;
    if (t1 <= 0) return { hold: { dir, heldMs }, dMs: 0 };
    const rate = Math.min(KEY_RATE_MAX, KEY_RATE_START * Math.pow(GROWTH_PER_S, (t0 + t1) / 2));
    return { hold: { dir, heldMs }, dMs: dir * rate * (t1 - t0) };
}
