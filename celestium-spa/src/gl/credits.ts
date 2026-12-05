// What the GPU landing owes the people whose work it shows: one entry per shipped asset (or group). The keys are the
// manifest's (public/tex/manifest.json) and credits.test.ts fails when the manifest ships an asset with no entry here.
// The wording and the flags come from docs/ASSETS.md; change them together. `changes` says in a few words what was done to
// the work: CC BY 4.0 asks that a change is indicated, and the NASA works are shown no less honestly.
export interface Credit {
    assets: readonly string[];
    what: string;
    by?: string;
    licence?: { name: string; url: string };
    changes?: string;
    note?: string;
}

export const CREDITS: readonly Credit[] = [
    { assets: ['milkyWay'], what: 'Milky Way panorama', by: 'ESO/S. Brunier', licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' }, changes: 'stars removed, band isolated, resized and recompressed for the web' },
    { assets: ['earthDay'], what: 'Earth', by: 'NASA Earth Observatory, Blue Marble Next Generation', changes: 'resized and recompressed for the web' },
    { assets: ['earthLights'], what: 'Earth at night (Black Marble 2016)', by: 'NASA Earth Observatory image by Joshua Stevens, using Suomi NPP VIIRS data from Miguel Román, NASA GSFC', changes: 'noise cleaned, glow added, resized and recompressed for the web' },
    { assets: ['moon'], what: 'Moon', by: 'NASA/GSFC/Arizona State University (LRO WAC)', changes: 'tiles stitched, greyscale, resized and recompressed for the web' },
    { assets: ['stars'], what: 'Stars', by: 'Yale Bright Star Catalogue via NASA HEASARC', changes: 'packed into a compact binary list for the web' },
    { assets: ['clouds', 'faintStars'], what: 'Clouds and the faintest stars', note: 'Procedural: drawn for this page, not observations. The faintest stars are decoration, not a catalogue.' },
];
