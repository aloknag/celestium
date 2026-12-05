// The Instrument (/cosmos?gl=1): the old HUD's numbers, from the same hooks, as annotations over the sky held on its dial
// (or over the flat dial while the sky loads, and where it cannot run). The day's turn (ρ) changes several times a
// second: only the coordinate line and the dial's hand take it, and every other part is memoized on plain values.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactElement } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';

import { useCelestium } from '../../hooks/useCelestium';
import { useConstellation } from '../../hooks/useConstellation';
import { parseGlParams } from '../../lib/glParams';
import { skyAt } from '../../lib/sky';
import type { SceneLink } from '../../pages/Landing';
import { useStore } from '../../store/store';
import { Chrome } from './Chrome';
import { CoordinateLine } from './CoordinateLine';
import { FlatDial } from './FlatDial';
import { alphaDigits, countdownWords } from './model';
import type { Mode, SymbolKey } from './model';
import { EventPanel, MoonPanel, ObserverPanel, SectorPanel } from './panels';
import { ignite, LINK } from './style';
import { useSkySettings, useStage } from './useScene';

// The sky's credits belong wherever its pictures show (ESO CC BY 4.0, NASA); the GPU chunk is loaded by then.
const GlCredits = lazy(() => import('../../gl').then(m => ({ default: m.GlCredits })));

// Wide: three columns around the dial. Short and landscape: dial beside the sections. Otherwise: dial above them.
const WIDE = '(min-width: 1024px) and (min-height: 600px)';
const SIDE = '(orientation: landscape)';
const COLUMN = 'flex w-[272px] shrink-0 flex-col gap-5 pt-[clamp(8px,7vh,96px)]';

function useMedia(query: string): boolean {
    return useSyncExternalStore(
        changed => {
            const media = window.matchMedia(query);
            media.addEventListener('change', changed);
            return () => media.removeEventListener('change', changed);
        },
        () => window.matchMedia(query).matches,
    );
}

// The Sun's true longitude moves a thousandth of a degree a minute; every ten seconds is ample.
function useTrueSun(): number {
    const [lon, setLon] = useState(() => skyAt(new Date()).sunLon);
    useEffect(() => {
        const timer = setInterval(() => setLon(skyAt(new Date()).sunLon), 10_000);
        return () => clearInterval(timer);
    }, []);
    return lon;
}

export function InstrumentPage({ scene }: { scene: SceneLink }): ReactElement {
    const { aeon, epoch, solar, lunarPhase, rotation, mode, toggleMode, geoStatus } = useCelestium();
    const sector = useConstellation(solar.arc);
    const sunLon = useTrueSun();
    const wide = useMedia(WIDE);
    const landscape = useMedia(SIDE);
    // The wallpaper (?wallpaper=1): no controls, links or hints (gl.css), its own margins, and nothing that needs a tap:
    // on a phone, or a short screen too narrow for three columns, only the coordinate line over the dial; on a tablet held
    // upright the panels open under it.
    const [{ wallpaper }] = useState(() => parseGlParams(window.location.search));
    const screen = scene.wallpaper;
    const layout = screen ? (screen.compact || (!wide && landscape) ? 'glance' : wide ? 'wide' : 'grid') : wide ? 'wide' : landscape ? 'side' : 'tall';
    const reduced = useReducedMotion() ?? false;
    const [focus, setFocus] = useState<SymbolKey | null>(null);
    const { search } = useLocation();
    const { mirrored, place } = useSkySettings(scene);
    const arc = solar.arc === null ? null : parseFloat(solar.arc);
    // days and hours, for the dial (the full countdown is under the coordinate line)
    const shortCountdown = solar.countdown === null ? null : countdownWords(solar.countdown.split(' ').slice(0, 2).join(' '));

    const page = useRef<HTMLDivElement>(null);
    const dialBox = useRef<HTMLDivElement>(null);
    useStage(scene.stage, page, dialBox, { arc, countdown: shortCountdown, focus, latitude: geoStatus.latitude, longitude: geoStatus.longitude, layout });

    // toggleMode is a new function on every render; the memoized panel gets one that stays put.
    const toggle = useRef(toggleMode);
    useLayoutEffect(() => { toggle.current = toggleMode; });
    const selectMode = useCallback((next: Mode) => {
        if (next !== useStore.getState().mode) toggle.current();
    }, []);

    const credits = useMemo(() => (scene.up ? <Suspense fallback={null}><GlCredits /></Suspense> : undefined), [scene.up]);
    const section = { wide: wide || wallpaper, reduced };

    // The flat dial gives way to the sky once the sky is up, and comes back if it fails. Arriving from the sky, it is not
    // even mounted until then (that mount is part of the tap's answer).
    const [arrivedFromSky] = useState(() => scene.up);
    const dial = (arrivedFromSky && scene.up) ? null : (
        <div {...ignite(reduced, 0.1, 'h-full w-full')}>
            <div className={`h-full w-full ${reduced ? '' : 'transition-[opacity,visibility] duration-700'} ${scene.up ? 'invisible opacity-0' : ''}`}>
                <FlatDial
                    rho={parseFloat(rotation)}
                    arc={arc}
                    sunLon={sunLon}
                    sector={sector}
                    lunar={lunarPhase}
                    countdown={shortCountdown}
                    focus={focus}
                    large={!wide}
                    mirrored={mirrored}
                />
            </div>
        </div>
    );
    const sectorPanel = <SectorPanel sector={sector} season={solar.season} arc={solar.arc} sunLon={sunLon} {...section} />;
    const observerPanel = (
        <ObserverPanel
            mode={mode}
            latitude={geoStatus.latitude}
            longitude={geoStatus.longitude}
            loading={geoStatus.loading}
            error={geoStatus.error}
            permission={geoStatus.permission}
            place={place}
            onSelectMode={selectMode}
            onLocate={geoStatus.requestLocation}
            onManual={geoStatus.setManualLocation}
            {...section}
        />
    );
    const eventPanel = <EventPanel latitude={geoStatus.latitude} longitude={geoStatus.longitude} {...section} />;
    const moonPanel = <MoonPanel lunar={lunarPhase} {...section} />;
    const manifesto = (
        <p data-clear={wide ? true : undefined} {...ignite(reduced, 0.85, `m-0 shrink-0 text-center text-[14px] ${wide ? 'mx-auto py-4' : 'py-3'}`)}>
            <Link to={`/help${search}`} className={LINK}>The manifesto</Link>
        </p>
    );
    // A wallpaper has no Menu to hold the credits of the pictures behind it.
    const creditLine = screen && scene.up ? (
        <p data-clear data-sky="credit" className="m-0 shrink-0 py-2 text-center font-sky-mono text-[9px] leading-[12px] text-night-dim opacity-70">{screen.credit}</p>
    ) : null;
    const sections = (
        <>
            {sectorPanel}
            {observerPanel}
            {eventPanel}
            {moonPanel}
            {manifesto}
        </>
    );

    return (
        <div className="gl-root">
            <div ref={page} data-instrument data-layout={layout} data-sky-up={scene.up ? 1 : 0} data-wallpaper={wallpaper || undefined} className="absolute inset-0 z-10 overflow-hidden" style={screen?.insets}>
                <div className={`mx-auto flex h-full max-w-[1500px] flex-col ${wide ? 'px-7' : 'px-4'}`}>
                    {layout !== 'glance' && <Chrome extra={credits} />}

                    <div data-clear className={`relative z-20 shrink-0 ${wide ? '-mt-6' : 'mt-3'}`}>
                        <CoordinateLine
                            aeon={aeon}
                            epoch={epoch}
                            alpha={alphaDigits(solar)}
                            arc={solar.arc}
                            lambda={lunarPhase}
                            rho={rotation}
                            focus={focus}
                            onSky={scene.up}
                            onSelect={setFocus}
                        />
                        <p data-value="status" className={`m-0 mt-1 text-center text-[14px] italic ${solar.isNull ? 'text-[#f0958a]' : 'text-night-dim'}`}>
                            {solar.isNull ? (
                                <>Null interval. Alignment pending, <span data-value="countdown" className="font-sky-mono not-italic tabular-nums">{countdownWords(solar.countdown)}</span></>
                            ) : 'Kinetic year'}
                        </p>
                    </div>

                    {layout === 'wide' ? (
                        <>
                            <div className="flex min-h-0 flex-1 items-start gap-8 py-2">
                                <div data-clear className={COLUMN}>
                                    {sectorPanel}
                                    {observerPanel}
                                </div>
                                <div ref={dialBox} data-stage className="min-h-0 min-w-0 flex-1 self-stretch">{dial}</div>
                                <div data-clear className={COLUMN}>
                                    {eventPanel}
                                    {moonPanel}
                                </div>
                            </div>
                            {wallpaper ? creditLine : manifesto}
                        </>
                    ) : layout === 'glance' || layout === 'grid' ? (
                        <>
                            <div ref={dialBox} data-stage className="mt-2 min-h-0 w-full flex-1">{dial}</div>
                            {layout === 'grid' && (
                                <div data-clear className="mx-auto grid w-full max-w-[720px] shrink-0 grid-cols-2 items-start gap-x-8 gap-y-4 pt-2">
                                    {sectorPanel}
                                    {observerPanel}
                                    {eventPanel}
                                    {moonPanel}
                                </div>
                            )}
                            {creditLine}
                        </>
                    ) : layout === 'side' ? (
                        <div className="flex min-h-0 flex-1 gap-4 py-2">
                            <div ref={dialBox} data-stage className="aspect-square h-full max-w-[50%] shrink-0">{dial}</div>
                            <div data-clear className="min-w-0 flex-1 overflow-y-auto overscroll-contain">{sections}</div>
                        </div>
                    ) : (
                        <>
                            <div ref={dialBox} data-stage className="mt-1 h-[max(176px,min(calc(100vw-32px),calc(100dvh-368px),520px))] w-full shrink-0">{dial}</div>
                            <div data-clear className="mx-auto mt-1 min-h-0 w-full max-w-[520px] flex-1 overflow-y-auto overscroll-contain">{sections}</div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
