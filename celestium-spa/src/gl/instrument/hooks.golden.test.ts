// The Instrument shows the old HUD's numbers. This runs the old page's own hooks, composed as pages/Dashboard.tsx
// composes them, at fixed instants and pins what they return. Values are written as the old page formats them.
import { act, createElement, useLayoutEffect } from 'react';
import { Settings } from 'luxon';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCelestium } from '../../hooks/useCelestium';
import { useConstellation } from '../../hooks/useConstellation';
import { useCosmicEvent } from '../../hooks/useCosmicEvent';
import { useStore } from '../../store/store';

const ZONE = 'Europe/Paris';
const PARIS = { latitude: 48.8566, longitude: 2.3522 };

// React DOM needs very little of a DOM to run a component that renders nothing. This is that little.
const listeners = { addEventListener() {}, removeEventListener() {} };
const doc: Record<string, unknown> = { nodeType: 9, activeElement: null, ...listeners };
const container = { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', ownerDocument: doc, textContent: '', ...listeners };

type Location = 'granted' | 'denied';
let location: Location = 'granted';

let createRoot: typeof import('react-dom/client').createRoot;
beforeAll(async () => {
    Settings.defaultZone = ZONE;       // every date the HUD formats or counts from goes through Luxon
    const win = { document: doc, HTMLIFrameElement: class {}, event: undefined };
    doc.defaultView = win;
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('navigator', {
        userAgent: 'node',
        geolocation: {
            getCurrentPosition: (ok: (p: unknown) => void, fail: (e: unknown) => void) => {
                if (location === 'granted') ok({ coords: PARIS });
                else fail({ code: 1, message: 'User denied Geolocation' });
            },
        },
    });
    ({ createRoot } = await import('react-dom/client'));
});

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(Date.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
    for (const level of ['log', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
    useStore.setState({ mode: 'STANDARD', focusedSector: null });
    location = 'granted';
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

type Hud = ReturnType<typeof useCelestium> & { sector: string; event: ReturnType<typeof useCosmicEvent> };

// Mounts the hooks at `at`, optionally switches to TRUE_SOLAR, and reads them once everything has settled.
async function readHud(at: string, options: { trueSolar?: Location } = {}): Promise<Hud> {
    vi.setSystemTime(new Date(at));
    let seen: Hud | undefined;
    function Probe() {
        const hud = useCelestium();
        const sector = useConstellation(hud.solar.arc);
        const event = useCosmicEvent(hud.geoStatus.latitude, hud.geoStatus.longitude);
        useLayoutEffect(() => {
            seen = { ...hud, sector, event };
        });
        return null;
    }
    const root = createRoot(container as unknown as Element);
    const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(40); });
    await act(async () => { root.render(createElement(Probe)); });
    await settle();
    if (options.trueSolar) {
        location = options.trueSolar;
        await act(async () => { seen!.toggleMode(); });
        await settle();
    }
    await act(async () => { root.unmount(); });
    return seen!;
}

// The strings the old Dashboard, SidePanel and RightPanel put on screen.
function onTheOldPage(hud: Hud) {
    const lp = parseInt(hud.lunarPhase, 10);
    const { latitude, longitude } = hud.geoStatus;
    return {
        godString: [
            hud.aeon, '::', hud.epoch, '.',
            hud.solar.isNull ? 'NULL' : Math.floor(parseFloat(hud.solar.arc || '0')).toString().padStart(3, '0'),
            '.', hud.lunarPhase, '|', `${hud.rotation}°`,
        ].join(' '),
        arc: hud.solar.arc,
        sector: hud.sector,
        season: hud.solar.season,
        status: hud.solar.isNull ? 'NULL INTERVAL' : 'KINETIC YEAR',
        countdown: hud.solar.countdown,
        tide: lp <= 3 || (lp >= 12 && lp <= 18) || lp >= 27 ? 'High (Spring Tides)' : 'Moderate (Neap Tides)',
        mode: hud.mode,
        location: `${latitude === null ? '---.----' : latitude.toFixed(4)}, ${longitude === null ? '---.----' : longitude.toFixed(4)}`,
        event: hud.event && `${hud.event.name} | ${hud.event.timeUntil} | ${hud.event.formattedDate}`,
    };
}

describe('the old HUD at fixed instants', () => {
    it('in spring, on civil time', async () => {
        expect(onTheOldPage(await readHud('2026-06-15T12:00:00Z'))).toMatchInlineSnapshot(`
          {
            "arc": "86.885",
            "countdown": null,
            "event": "PERIGEE SYZYGY (SUPERMOON) | NOW | CURRENTLY VISIBLE",
            "godString": "175k :: 358° . 086 . 00 | 210.000°",
            "location": "---.----, ---.----",
            "mode": "STANDARD",
            "season": "Spring (Growth)",
            "sector": "TAURUS",
            "status": "KINETIC YEAR",
            "tide": "High (Spring Tides)",
          }
        `);
    });

    it('late in the year', async () => {
        expect(onTheOldPage(await readHud('2027-01-06T10:00:00Z'))).toMatchInlineSnapshot(`
          {
            "arc": "291.801",
            "countdown": null,
            "event": "APOGEE SYZYGY (MICROMOON) | NOW | CURRENTLY VISIBLE",
            "godString": "175k :: 358° . 291 . 28 | 165.000°",
            "location": "---.----, ---.----",
            "mode": "STANDARD",
            "season": "Winter (Dormancy)",
            "sector": "SAGITTARIUS",
            "status": "KINETIC YEAR",
            "tide": "High (Spring Tides)",
          }
        `);
    });

    it('inside the Null Interval', async () => {
        expect(onTheOldPage(await readHud('2027-03-17T00:00:00Z'))).toMatchInlineSnapshot(`
          {
            "arc": null,
            "countdown": "3d 20h 25m 0s",
            "event": "VERNAL EQUINOX | 3 DAYS | Mar 20, 2027 21:24",
            "godString": "175k :: 358° . NULL . 09 | 15.000°",
            "location": "---.----, ---.----",
            "mode": "STANDARD",
            "season": "Calibration",
            "sector": "UNKNOWN SECTOR",
            "status": "NULL INTERVAL",
            "tide": "Moderate (Neap Tides)",
          }
        `);
    });

    it('past the old end of the equinox table', async () => {
        expect(onTheOldPage(await readHud('2031-07-01T00:00:00Z'))).toMatchInlineSnapshot(`
          {
            "arc": "102.180",
            "countdown": null,
            "event": "AUTUMNAL EQUINOX | 84 DAYS | Sep 23, 2031 07:15",
            "godString": "175k :: 358° . 102 . 10 | 30.000°",
            "location": "---.----, ---.----",
            "mode": "STANDARD",
            "season": "Summer (Ascension)",
            "sector": "GEMINI",
            "status": "KINETIC YEAR",
            "tide": "Moderate (Neap Tides)",
          }
        `);
    });

    it('in TRUE_SOLAR with a location', async () => {
        expect(onTheOldPage(await readHud('2026-06-15T12:00:00Z', { trueSolar: 'granted' }))).toMatchInlineSnapshot(`
          {
            "arc": "86.885",
            "countdown": null,
            "event": "PERIGEE SYZYGY (SUPERMOON) | NOW | CURRENTLY VISIBLE",
            "godString": "175k :: 358° . 086 . 00 | 181.908°",
            "location": "48.8566, 2.3522",
            "mode": "TRUE_SOLAR",
            "season": "Spring (Growth)",
            "sector": "TAURUS",
            "status": "KINETIC YEAR",
            "tide": "High (Spring Tides)",
          }
        `);
    });

    it('ejects from TRUE_SOLAR when location is denied', async () => {
        expect(onTheOldPage(await readHud('2026-06-15T12:00:00Z', { trueSolar: 'denied' }))).toMatchInlineSnapshot(`
          {
            "arc": "86.885",
            "countdown": null,
            "event": "PERIGEE SYZYGY (SUPERMOON) | NOW | CURRENTLY VISIBLE",
            "godString": "175k :: 358° . 086 . 00 | 210.000°",
            "location": "---.----, ---.----",
            "mode": "STANDARD",
            "season": "Spring (Growth)",
            "sector": "TAURUS",
            "status": "KINETIC YEAR",
            "tide": "High (Spring Tides)",
          }
        `);
    });
});
