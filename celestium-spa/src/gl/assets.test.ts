// The renderer takes what the page's <head> has already asked for (vite-plugins/gpuPreload.ts), once.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ask } from './assets';

const HREF = 'https://sky.example/cosmos';

afterEach(() => vi.unstubAllGlobals());

function page(early: Record<string, Promise<Response>> = {}) {
    const fetched = vi.fn(async (url: string) => new Response(`fresh ${url}`));
    vi.stubGlobal('window', { location: { href: HREF }, __gpuEarly: early });
    vi.stubGlobal('fetch', fetched);
    return fetched;
}

describe('asking for an asset', () => {
    it('takes the early answer for the same file, and only once', async () => {
        const fetched = page({ 'https://sky.example/tex/manifest.json': Promise.resolve(new Response('early')) });
        expect(await (await ask('/tex/manifest.json')).text()).toBe('early');
        expect(await (await ask('/tex/manifest.json')).text()).toBe('fresh /tex/manifest.json');
        expect(fetched).toHaveBeenCalledTimes(1);
    });

    it('asks afresh when the early request failed', async () => {
        const failed = Promise.reject(new TypeError('Failed to fetch'));
        failed.catch(() => {});
        const fetched = page({ 'https://sky.example/tex/a.webp': failed });
        expect(await (await ask('https://sky.example/tex/a.webp')).text()).toBe('fresh https://sky.example/tex/a.webp');
        expect(fetched).toHaveBeenCalledTimes(1);
    });

    it('just asks when nothing was asked early', async () => {
        const fetched = page();
        await ask('/tex/b.webp');
        expect(fetched).toHaveBeenCalledWith('/tex/b.webp');
    });
});
