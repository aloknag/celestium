// What the GPU landing owes the people whose work it shows: one entry per shipped asset (or group). The keys are the
// manifest's (public/tex/manifest.json) and credits.test.ts fails when the manifest ships an asset with no entry here.
// The wording and the flags come from docs/ASSETS.md; change them together.
export interface Credit {
    assets: readonly string[];
    what: string;
    by?: string;
    licence?: { name: string; url: string };
    note?: string;
}

export const CREDITS: readonly Credit[] = [
    { assets: ['milkyWay'], what: 'Milky Way panorama', by: 'ESO/S. Brunier', licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' } },
    { assets: ['earthDay'], what: 'Earth', by: 'NASA Earth Observatory, Blue Marble Next Generation' },
    { assets: ['earthLights'], what: 'Earth at night', by: 'NASA Earth Observatory, Black Marble 2016' },
    { assets: ['moon'], what: 'Moon', by: 'NASA/GSFC/Arizona State University (LRO WAC)' },
    { assets: ['stars'], what: 'Stars', by: 'Yale Bright Star Catalogue via NASA HEASARC' },
    { assets: ['clouds', 'faintStars'], what: 'Clouds and the faintest stars', note: 'Procedural: drawn for this page, not observations. The faintest stars are decoration, not a catalogue.' },
];
