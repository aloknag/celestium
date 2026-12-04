import type { PlanetName } from './skyPlanets';
import type { Vec3 } from './vec';

// How the planets look on the ring (cinematic restraint: small lit discs, a faint halo, a muted colour hint) and how
// their names and the Menu's highlight behave. Pure, so the sizes, the label order and the highlight are tested.

// Linear light. Mars warm, Venus pale, Jupiter cream, Saturn gold, Mercury grey: a hint, not a paint box.
export const PLANET_TINT: Record<PlanetName, Vec3> = {
    Mercury: [0.78, 0.78, 0.80],
    Venus: [1.0, 0.93, 0.78],
    Mars: [1.0, 0.42, 0.24],
    Jupiter: [1.0, 0.80, 0.55],
    Saturn: [0.92, 0.70, 0.36],
};

export interface PlanetLook {
    core: number;   // disc radius, CSS px
    halo: number;   // strength of the soft halo, 0..1
    gain: number;   // brightness of the disc (linear light; a little over 1 lets Venus bloom a hair)
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// From apparent magnitude: +2 and fainter is the smallest, -4.5 and brighter the largest. Venus (about -4) and Jupiter
// (-2 to -3) come out clearly ahead of Mercury, Mars and Saturn on an ordinary night; Mars at a close opposition
// (-2) or Mercury at its best (-1) get larger with their light, as they should. (Keep words that are also Tailwind utility
// names out of comments and strings in src/lib: the main Tailwind config scans it, and each one adds a rule to the default
// route's stylesheet. Check the built main CSS against the last wave's.)
export function planetLook(mag: number): PlanetLook {
    const b = clamp01((2.0 - mag) / 6.5);
    return { core: 1.35 + 2.1 * b, halo: 0.03 + 0.55 * b * b, gain: 0.6 + 0.6 * b };
}

// Which label wins when two collide (lower wins): the brighter planet, and always the highlighted one. Between the
// Moon's label (0.5) and the constellation names (1 and more).
export const planetLabelPriority = (mag: number, highlighted: boolean): number =>
    highlighted ? -1 : 0.6 + 0.3 * clamp01((mag + 5) / 10);

// The highlight a Menu row asks for: a few seconds of a hairline ring and a halo round the planet, with its name held on.
export const HIGHLIGHT_MS = 4500;
const RISE_MS = 180;
const FALL_MS = 700;
const BREATH_HZ = 0.9;
const smooth = (t: number) => t * t * (3 - 2 * t);

// 0..1 for the time since it was asked for. Reduced motion: held at full strength, then off, with no pulse or fade.
export function highlightLevel(elapsedMs: number, reduced: boolean): number {
    if (!(elapsedMs >= 0) || elapsedMs >= HIGHLIGHT_MS) return 0;
    if (reduced) return 1;
    const breath = 0.94 + 0.06 * Math.sin((elapsedMs / 1000) * 2 * Math.PI * BREATH_HZ);
    return smooth(clamp01(elapsedMs / RISE_MS)) * smooth(clamp01((HIGHLIGHT_MS - elapsedMs) / FALL_MS)) * breath;
}
