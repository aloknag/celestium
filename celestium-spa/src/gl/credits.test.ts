import { describe, it, expect } from 'vitest';
import manifestRaw from '../../public/tex/manifest.json?raw';
import { CREDITS } from './credits';
import { WALLPAPER_CREDIT } from './wallpaperCredit';

// The manifest is what the page loads: every key in it is an asset the page shows.
const manifest = JSON.parse(manifestRaw) as { maps: Record<string, unknown>; stars?: unknown; faintStars?: unknown };
const shipped = [...Object.keys(manifest.maps), ...(manifest.stars ? ['stars'] : []), ...(manifest.faintStars ? ['faintStars'] : [])];
const credited = CREDITS.flatMap(c => c.assets);

describe('the credits in the Menu', () => {
    it('has an entry for every asset the manifest ships, so a new asset cannot arrive uncredited', () => {
        expect(shipped.length).toBeGreaterThanOrEqual(7);
        expect(shipped.filter(a => !credited.includes(a))).toEqual([]);
    });

    it('names no asset that is not shipped, and none twice', () => {
        expect(credited.filter(a => !shipped.includes(a))).toEqual([]);
        expect(new Set(credited).size).toBe(credited.length);
    });

    it('credits the Milky Way to ESO/S. Brunier under CC BY 4.0, with a link to the licence', () => {
        const eso = CREDITS.find(c => c.assets.includes('milkyWay'));
        expect(eso?.by).toBe('ESO/S. Brunier');
        expect(eso?.licence?.name).toBe('CC BY 4.0');
        expect(eso?.licence?.url).toBe('https://creativecommons.org/licenses/by/4.0/');
    });

    it('says what was changed in every credited work, in a few words (CC BY 4.0 asks for it)', () => {
        const credited = CREDITS.filter(c => c.by);
        expect(credited.length).toBe(5);
        for (const c of credited) {
            expect(c.changes, c.what).toBeTruthy();
            expect(c.changes!.length, c.what).toBeLessThanOrEqual(80);
        }
        expect(CREDITS.find(c => c.assets.includes('milkyWay'))?.changes).toMatch(/resized and recompressed/);
    });

    it('credits the NASA imagery and the Bright Star Catalogue, as docs/ASSETS.md words it', () => {
        const by = (a: string) => CREDITS.find(c => c.assets.includes(a))?.by ?? '';
        expect(by('earthDay')).toMatch(/NASA/);
        expect(by('earthLights')).toMatch(/NASA/);
        expect(by('moon')).toMatch(/NASA/);
        expect(by('stars')).toMatch(/HEASARC/);
    });

    it("gives the night lights the source page's own credit line, which names the image maker and the data", () => {
        expect(CREDITS.find(c => c.assets.includes('earthLights'))?.by).toBe('NASA Earth Observatory image by Joshua Stevens, using Suomi NPP VIIRS data from Miguel Román, NASA GSFC');
    });

    it("gives a wallpaper, which has no Menu, one line crediting the pictures, with what CC BY 4.0 asks", () => {
        expect(WALLPAPER_CREDIT).toMatch(/ESO\/S\. Brunier/);
        expect(WALLPAPER_CREDIT).toMatch(/CC BY 4\.0/);
        expect(WALLPAPER_CREDIT).toMatch(/modified/);
        expect(WALLPAPER_CREDIT).toMatch(/NASA/);
        expect(WALLPAPER_CREDIT.length).toBeLessThanOrEqual(70);
    });

    it('says the clouds (and the faintest stars) are procedural, not observations', () => {
        const c = CREDITS.find(x => x.assets.includes('clouds'));
        expect(c?.note).toMatch(/procedural/i);
        expect(c?.assets).toContain('faintStars');
    });

    it('only links to the licence: no other address is shipped in the credits', () => {
        const urls = CREDITS.flatMap(c => (c.licence ? [c.licence.url] : []));
        expect(urls).toEqual(['https://creativecommons.org/licenses/by/4.0/']);
    });
});
