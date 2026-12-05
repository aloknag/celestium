import { describe, it, expect, vi } from 'vitest';
import { DEFAULT_LAT, DEFAULT_LON, newPages, parseGlParams } from './glParams';

// These check the switched-off behaviour; src/gl/switch.test.ts checks the default-on one (lib/glDefault.ts).
vi.mock('./glDefault', () => ({ GPU_BY_DEFAULT: false }));

describe('parseGlParams', () => {
    it('is disabled without the gl param, so the default landing is untouched', () => {
        expect(parseGlParams('').enabled).toBe(false);
        expect(parseGlParams('?q=lite&perf=1').enabled).toBe(false);
    });

    it('ignores every other switch without gl=1, so no stray param can change the default landing', () => {
        const p = parseGlParams('?t=2027-01-06T11:00:00Z&q=lite&frame=stand&pitch=45&lat=10&lon=20&perf=1&intro=1&hand=mirror');
        expect(p).toEqual(parseGlParams(''));
        expect(p.fixedMs).toBeNull();
        expect(p.lat).toBe(DEFAULT_LAT);
    });

    it('gives the new pages only with gl=1 while the GPU sky is not the default', () => {
        expect(newPages('?gl=1')).toBe(true);
        for (const s of ['', '?gl=0', '?q=lite']) expect(newPages(s)).toBe(false);
    });

    it('enables only for gl=1', () => {
        expect(parseGlParams('?gl=1').enabled).toBe(true);
        for (const s of ['?gl=0', '?gl=true', '?gl=', '?gl=2']) expect(parseGlParams(s).enabled).toBe(false);
    });

    it('reads the tier override and ignores unknown tiers', () => {
        expect(parseGlParams('?gl=1&q=lite').tier).toBe('lite');
        expect(parseGlParams('?gl=1&q=standard').tier).toBe('standard');
        expect(parseGlParams('?gl=1&q=cinematic').tier).toBe('cinematic');
        expect(parseGlParams('?gl=1&q=ultra').tier).toBeNull();
        expect(parseGlParams('?gl=1').tier).toBeNull();
    });

    it('frame defaults to float and accepts stand and dial', () => {
        expect(parseGlParams('?gl=1').frame).toBe('float');
        expect(parseGlParams('?gl=1&frame=stand').frame).toBe('stand');
        expect(parseGlParams('?gl=1&frame=dial').frame).toBe('dial');
        expect(parseGlParams('?gl=1&frame=orbit').frame).toBe('float');
    });

    it('frame=mysky is My Sky, and a pin from the URL is not the default one', () => {
        expect(parseGlParams('?gl=1&frame=mysky')).toMatchObject({ frame: 'mysky', frameSet: true, pinned: false });
        expect(parseGlParams('?gl=1&lat=-33.9&lon=151.2').pinned).toBe(true);
        expect(parseGlParams('?gl=1&lat=200').pinned).toBe(false);       // out of range: the default pin
        expect(parseGlParams('?frame=mysky').frame).toBe('float');         // without gl=1 nothing is read
        expect(parseGlParams('?gl=1&frame=system')).toMatchObject({ frame: 'system', frameSet: true });
    });
    it('pitch is clamped to 18..90 (Cosmos to Dial) and junk is ignored', () => {
        expect(parseGlParams('?gl=1&pitch=45').pitchDeg).toBe(45);
        expect(parseGlParams('?gl=1&pitch=5').pitchDeg).toBe(18);
        expect(parseGlParams('?gl=1&pitch=120').pitchDeg).toBe(90);
        expect(parseGlParams('?gl=1&pitch=abc').pitchDeg).toBeNull();
        expect(parseGlParams('?gl=1').pitchDeg).toBeNull();
    });

    it('the "you" location defaults to Paris and accepts lat and lon', () => {
        const d = parseGlParams('?gl=1');
        expect([d.lat, d.lon]).toEqual([DEFAULT_LAT, DEFAULT_LON]);
        expect([DEFAULT_LAT, DEFAULT_LON]).toEqual([48.86, 2.35]);
        const p = parseGlParams('?gl=1&lat=-33.87&lon=151.21');
        expect([p.lat, p.lon]).toEqual([-33.87, 151.21]);
    });

    it('rejects out-of-range or non-numeric coordinates, one at a time', () => {
        const p = parseGlParams('?gl=1&lat=95&lon=12');
        expect([p.lat, p.lon]).toEqual([DEFAULT_LAT, 12]);
        const q = parseGlParams('?gl=1&lat=10&lon=oops');
        expect([q.lat, q.lon]).toEqual([10, DEFAULT_LON]);
        expect(parseGlParams('?gl=1&lon=181').lon).toBe(DEFAULT_LON);
    });

    it('t accepts epoch ms and ISO strings and rejects junk', () => {
        expect(parseGlParams('?gl=1&t=1800000000000').fixedMs).toBe(1800000000000);
        expect(parseGlParams('?gl=1&t=2027-01-06T11:00:00Z').fixedMs).toBe(Date.UTC(2027, 0, 6, 11));
        expect(parseGlParams('?gl=1&t=yesterday').fixedMs).toBeNull();
        expect(parseGlParams('?gl=1').fixedMs).toBeNull();
    });

    it('cap=1 marks a capture: the fixed time reads as live, with no SIMULATED badge', () => {
        expect(parseGlParams('?gl=1&t=2026-11-27T16:30:00Z').capture).toBe(false);
        expect(parseGlParams('?gl=1&t=2026-11-27T16:30:00Z&cap=1').capture).toBe(true);
    });

    it('stand=auto is the default: near the user below the Dial, far in it; near and far force a side', () => {
        expect(parseGlParams('?gl=1').standSide).toBe('auto');
        expect(parseGlParams('?gl=1&stand=near').standSide).toBe('near');
        expect(parseGlParams('?gl=1&stand=far').standSide).toBe('far');
    });

    it('faint=0 leaves out the decorative faint stars; they are on by default', () => {
        expect(parseGlParams('?gl=1').faint).toBe(true);
        expect(parseGlParams('?gl=1&faint=0').faint).toBe(false);
        expect(parseGlParams('?faint=0').faint).toBe(true);        // without gl=1 nothing is read
    });

    it('grid=1 asks for the debug graticule on the Earth', () => {
        expect(parseGlParams('?gl=1').grid).toBe(false);
        expect(parseGlParams('?gl=1&grid=1').grid).toBe(true);
    });

    it('perf, intro and hand switches', () => {
        const d = parseGlParams('?gl=1');
        expect([d.perf, d.intro, d.hand]).toEqual([false, 'auto', null]);     // null: not in the URL, so the stored Menu setting decides
        expect(parseGlParams('?gl=1&perf=1').perf).toBe(true);
        expect(parseGlParams('?gl=1&intro=1').intro).toBe('always');
        expect(parseGlParams('?gl=1&intro=0').intro).toBe('never');
        expect(parseGlParams('?gl=1&hand=mirror').hand).toBe('mirror');
        expect(parseGlParams('?gl=1&hand=physical').hand).toBe('physical');
        expect(parseGlParams('?gl=1&hand=left').hand).toBeNull();
    });

    it('tour=0 and tour=1 force the auto tour off and on; any other value leaves it to the setting', () => {
        expect(parseGlParams('?gl=1').tour).toBeNull();
        expect(parseGlParams('?gl=1&tour=0').tour).toBe(false);
        expect(parseGlParams('?gl=1&tour=1').tour).toBe(true);
        expect(parseGlParams('?gl=1&tour=2').tour).toBeNull();
    });

    it('tourMs=idle,dwell shortens the tour for tests and captures, and ignores nonsense', () => {
        expect(parseGlParams('?gl=1').tourMs).toBeNull();
        expect(parseGlParams('?gl=1&tourMs=1500,1200').tourMs).toEqual([1500, 1200]);
        for (const bad of ['1500', '1500,abc', '100,1200', '1500,1200,3', '']) expect(parseGlParams(`?gl=1&tourMs=${bad}`).tourMs).toBeNull();
    });

    it('frameSet says whether the URL chose a frame, which pins the view', () => {
        expect(parseGlParams('?gl=1').frameSet).toBe(false);
        for (const f of ['float', 'stand', 'dial']) expect(parseGlParams(`?gl=1&frame=${f}`).frameSet).toBe(true);
        expect(parseGlParams('?gl=1&frame=sideways').frameSet).toBe(false);
    });
});

describe('wallpaper mode (?wallpaper=1)', () => {
    const ALL = ['float', 'stand', 'dial', 'mysky', 'system', 'instrument'];

    it('is off without the flag, whatever else is there', () => {
        for (const s of ['?gl=1', '?gl=1&wallpaper=0', '?gl=1&wallpaper=true', '?gl=1&every=20&views=float']) expect(parseGlParams(s).wallpaper).toBe(false);
    });

    it('shows every view a minute by default', () => {
        const p = parseGlParams('?gl=1&wallpaper=1');
        expect(p.wallpaper).toBe(true);
        expect(p.everyMs).toBe(60_000);
        expect(p.views).toEqual(ALL);
    });

    it('reads every= in seconds, at least 10 and at most a day', () => {
        const every = (v: string) => parseGlParams(`?gl=1&wallpaper=1&every=${v}`).everyMs;
        expect(every('90')).toBe(90_000);
        expect(every('12.5')).toBe(12_500);
        expect(every('5')).toBe(10_000);
        expect(every('0')).toBe(10_000);
        expect(every('abc')).toBe(60_000);
        expect(every('')).toBe(60_000);
        expect(every('1e9')).toBe(86_400_000);
    });

    it('narrows to the views= named, ignoring unknown names and repeats; none known means all', () => {
        const views = (v: string) => parseGlParams(`?gl=1&wallpaper=1&views=${v}`).views;
        expect(views('float,system')).toEqual(['float', 'system']);
        expect(views('Instrument,%20mysky,mysky,bogus')).toEqual(['mysky', 'instrument']);
        expect(views('dial')).toEqual(['dial']);
        expect(views('bogus')).toEqual(ALL);
        expect(views('')).toEqual(ALL);
    });

    it('shows real time with no ignition and no auto tour, whatever the other switches say', () => {
        const p = parseGlParams('?gl=1&wallpaper=1&t=2027-01-06T11:00:00Z&intro=1&tour=1&lat=-33.9&lon=151.2');
        expect(p.fixedMs).toBeNull();
        expect(p.intro).toBe('never');
        expect(p.tour).toBe(false);
        expect([p.lat, p.lon]).toEqual([-33.9, 151.2]);
    });

    it('reads safe=top,right,bottom,left in px, and nothing else', () => {
        const safe = (v: string) => parseGlParams(`?gl=1&wallpaper=1&safe=${v}`).safe;
        expect(safe('0,0,48,0')).toEqual({ top: 0, right: 0, bottom: 48, left: 0 });
        expect(safe('25,80,64,0')).toEqual({ top: 25, right: 80, bottom: 64, left: 0 });
        for (const v of ['48', '0,0,48', '0,0,-1,0', 'a,b,c,d', '']) expect(safe(v)).toBeNull();
        expect(parseGlParams('?gl=1&safe=0,0,48,0').safe).toBeNull();      // only a wallpaper has margins to keep
    });

    it('still marks the page a wallpaper where the GPU sky is off, so the 2D sky shows no controls either', () => {
        const p = parseGlParams('?wallpaper=1&lat=10');
        expect(p.enabled).toBe(false);
        expect(p.wallpaper).toBe(true);
        expect(p.lat).toBe(DEFAULT_LAT);
    });
});
