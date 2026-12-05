import { titleCase } from './skyFormat';
import type { Wanderer } from './skyPlanets';

// The words of the Menu's Wanderers rows (voice: precise, quiet, numbers with units), kept apart from the markup so the
// rounding, the units and the signs are tested.

export interface WandererText {
    name: string;
    constellation: string;
    distance: string;     // "9.52 AU · 79.2 light-min"
    mag: string;          // "mag +0.9"
    sky: string;          // "Evening sky, 126° from the Sun"
    retro: boolean;
}

const MINUS = '−';

// One decimal, with its sign; a magnitude that rounds to zero is +0.0, never a negative zero.
const signedMag = (m: number): string => {
    const r = Math.round(m * 10) / 10;
    return `${r < 0 ? MINUS : '+'}${Math.abs(r).toFixed(1)}`;
};

export function formatWanderer(w: Wanderer): WandererText {
    return {
        name: w.name,
        constellation: titleCase(w.constellation),
        distance: `${w.distAu.toFixed(2)} AU · ${w.lightMin.toFixed(1)} light-min`,
        mag: `mag ${signedMag(w.mag)}`,
        sky: `${w.evening ? 'Evening' : 'Morning'} sky, ${Math.round(w.elong)}° from the Sun`,
        retro: w.retro,
    };
}

// The row's name for a screen reader: everything it shows, in a sentence, and what pressing it does.
export function wandererLabel(w: Wanderer): string {
    return `${w.name}, in ${titleCase(w.constellation)}, ${w.distAu.toFixed(2)} astronomical units, ${w.lightMin.toFixed(1)} light-minutes away, `
        + `${w.evening ? 'evening' : 'morning'} sky, ${Math.round(w.elong)} degrees from the Sun, magnitude ${signedMag(w.mag)}${w.retro ? ', retrograde' : ''}. Show on the ring.`;
}
