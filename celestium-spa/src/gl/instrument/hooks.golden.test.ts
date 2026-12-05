// The Instrument shows the old HUD's numbers. This runs the old page's own hooks, composed as pages/Dashboard.tsx
// composes them, at fixed instants and checks what they return against hooks.golden.json, written as the old page
// formats them. scripts/capture/interact.mjs compares the new page's words with the same file.
import { act, createElement, useLayoutEffect } from 'react';
import { Settings } from 'luxon';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCelestium } from '../../hooks/useCelestium';
import { useConstellation } from '../../hooks/useConstellation';
import { useCosmicEvent } from '../../hooks/useCosmicEvent';
import { useStore } from '../../store/store';
import goldenRaw from './hooks.golden.json?raw';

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

interface Golden { label: string; name: string; at: string; solar?: Location; page: ReturnType<typeof onTheOldPage> }
const GOLDEN = JSON.parse(goldenRaw) as Golden[];

describe('the old HUD at fixed instants', () => {
    it.each(GOLDEN)('$name', async ({ at, solar, page }) => {
        expect(onTheOldPage(await readHud(at, { trueSolar: solar }))).toStrictEqual(page);
    });
});
