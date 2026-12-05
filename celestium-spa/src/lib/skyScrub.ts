// Scrub physics for the GPU landing: drag the Earth to turn time, let go and the offset eases
// back to NOW. The offset is added to the existing model clock in SkyScene, never a second clock.

export interface ScrubState {
    offsetMs: number;     // model time minus the model clock, signed
    velMsPerS: number;    // model-ms per real second, estimated while dragging
    dragging: boolean;
}

export const SIDEREAL_DAY_MS = 86164.0905e3;

export const SCRUB = {
    maxMs: 3 * 86400e3,   // ±3 days: a day of snap-back is ~3 turns of the Earth in 0.9 s
    settleMs: 900,        // time for the offset to fall to 1%
    omega: 7.4,           // 1/s: critically damped, (1 + ωt)e^(−ωt) = 1% at t = 0.9 s
};

const VELOCITY_TAU_MS = 80; // smoothing of the drag velocity estimate
const MAX_STEP_S = 10;      // a longer frame is settled anyway; keeps exp() finite
const clamp = (x: number, lim: number) => Math.min(lim, Math.max(-lim, x));

export const initialScrub = (): ScrubState => ({ offsetMs: 0, velMsPerS: 0, dragging: false });
// The readout shows whole seconds, so a smaller offset is invisible and must not light SIMULATED.
export const isScrubbed = (s: ScrubState): boolean => Math.abs(s.offsetMs) >= 1000;
export const grab = (s: ScrubState): ScrubState => ({ ...s, dragging: true, velMsPerS: 0 });
export const release = (s: ScrubState): ScrubState => ({ ...s, dragging: false });

// Move the offset by dMs of model time in a frame of dtMs real time, within maxMs (wider in System), though never cutting an
// offset that is already further out.
export function dragBy(s: ScrubState, dMs: number, dtMs: number, maxMs: number = SCRUB.maxMs): ScrubState {
    const inst = dtMs > 0 ? (dMs * 1000) / dtMs : 0;
    const k = 1 - Math.exp(-Math.max(dtMs, 0) / VELOCITY_TAU_MS);
    return {
        offsetMs: clamp(s.offsetMs + dMs, Math.max(maxMs, Math.abs(s.offsetMs))),
        velMsPerS: s.velMsPerS + (inst - s.velMsPerS) * k,
        dragging: true,
    };
}

// Closed form of x'' = −ω²x − 2ωx', so any frame length is exact: x(t) = (A + Bt)e^(−ωt).
export function stepScrub(s: ScrubState, dtMs: number): ScrubState {
    if (s.dragging || dtMs <= 0) return s;
    const t = Math.min(dtMs / 1000, MAX_STEP_S);
    const w = SCRUB.omega;
    const A = s.offsetMs;
    const B = s.velMsPerS + w * A;
    const e = Math.exp(-w * t);
    const offsetMs = (A + B * t) * e;
    const velMsPerS = (B - w * (A + B * t)) * e;
    if (Math.abs(offsetMs) < 2 && Math.abs(velMsPerS) < 1000) return initialScrub();
    return { offsetMs, velMsPerS, dragging: false };
}

// "Grab the planet": a drag of one Earth radius turns it one radian (a full circumference is a
// sidereal day), so dragging across the disc is ~7.6 h.
export const pxToMs = (dx: number, earthPx: number): number => (dx / earthPx) * (SIDEREAL_DAY_MS / (2 * Math.PI));
