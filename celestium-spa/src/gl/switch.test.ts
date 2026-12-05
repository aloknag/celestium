// The prepared switch (lib/glDefault.ts), turned on: what each URL gets once the GPU sky is the default.
import { describe, expect, it, vi } from 'vitest';

import { newPages, parseGlParams } from '../lib/glParams';

vi.mock('../lib/glDefault', () => ({ GPU_BY_DEFAULT: true }));

describe('with the GPU sky the default', () => {
    it('turns it on without any URL switch, and reads the other switches', () => {
        const p = parseGlParams('?frame=system&q=lite');
        expect(p.enabled).toBe(true);
        expect(p.frame).toBe('system');
        expect(p.tier).toBe('lite');
        expect(parseGlParams('').enabled).toBe(true);
        expect(parseGlParams('?gl=1').enabled).toBe(true);
    });

    it('turns it off with gl=0, and every other switch with it', () => {
        const p = parseGlParams('?gl=0&frame=system&hand=mirror');
        expect(p.enabled).toBe(false);
        expect(p.frame).toBe('float');
        expect(p.hand).toBeNull();
    });

    it('makes the plain address a wallpaper with ?wallpaper=1, and keeps it one with gl=0 (the 2D sky)', () => {
        expect(parseGlParams('?wallpaper=1').wallpaper).toBe(true);
        expect(parseGlParams('?wallpaper=1').enabled).toBe(true);
        expect(parseGlParams('?gl=0&wallpaper=1')).toMatchObject({ enabled: false, wallpaper: true });
        expect(parseGlParams('').wallpaper).toBe(false);
    });

    it('gives the new pages to every URL, gl=0 included', () => {
        for (const s of ['', '?gl=0', '?gl=1', '?frame=dial']) expect(newPages(s)).toBe(true);
    });
});
