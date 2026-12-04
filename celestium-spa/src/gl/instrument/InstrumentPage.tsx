// The Instrument (/cosmos?gl=1): the old HUD's numbers, from the same hooks, as annotations around a dial.
// The day's turn (ρ) changes several times a second: only the coordinate line and the dial's hand take it, and every
// other part is memoized on plain values.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactElement } from 'react';
import { MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';

import { useCelestium } from '../../hooks/useCelestium';
import { useConstellation } from '../../hooks/useConstellation';
import { skyAt } from '../../lib/sky';
import { useStore } from '../../store/store';
import { Chrome } from './Chrome';
import { CoordinateLine } from './CoordinateLine';
import { FlatDial } from './FlatDial';
import { alphaDigits, countdownWords } from './model';
import type { Mode, SymbolKey } from './model';
import { EventPanel, MoonPanel, ObserverPanel, SectorPanel } from './panels';
import { LINK } from './style';

const WIDE = '(min-width: 1024px) and (min-height: 600px)';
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

export function InstrumentPage(): ReactElement {
    const { aeon, epoch, solar, lunarPhase, rotation, mode, toggleMode, geoStatus } = useCelestium();
    const sector = useConstellation(solar.arc);
    const sunLon = useTrueSun();
    const wide = useMedia(WIDE);
    const reduced = useReducedMotion() ?? false;
    const [focus, setFocus] = useState<SymbolKey | null>(null);
    const { search } = useLocation();

    // toggleMode is a new function on every render; the memoized panel gets one that stays put.
    const toggle = useRef(toggleMode);
    useLayoutEffect(() => { toggle.current = toggleMode; });
    const selectMode = useCallback((next: Mode) => {
        if (next !== useStore.getState().mode) toggle.current();
    }, []);

    const arc = solar.arc === null ? null : parseFloat(solar.arc);
    const section = { wide, reduced };
    const dial = (
        <FlatDial
            rho={parseFloat(rotation)}
            arc={arc}
            sunLon={sunLon}
            sector={sector}
            lunar={lunarPhase}
            countdown={solar.countdown === null ? null : countdownWords(solar.countdown.split(' ').slice(0, 2).join(' '))}
            focus={focus}
            large={!wide}
        />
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
            onSelectMode={selectMode}
            onLocate={geoStatus.requestLocation}
            onManual={geoStatus.setManualLocation}
            {...section}
        />
    );
    const eventPanel = <EventPanel latitude={geoStatus.latitude} longitude={geoStatus.longitude} {...section} />;
    const moonPanel = <MoonPanel lunar={lunarPhase} {...section} />;
    const appear = (delay: number) => ({
        initial: reduced ? false as const : { opacity: 0 },
        animate: { opacity: 1 },
        transition: { duration: reduced ? 0 : 0.9, delay: reduced ? 0 : delay },
    });

    return (
        <MotionConfig reducedMotion="user">
            <div className="gl-root">
                <div data-instrument className={`fixed inset-0 bg-night-bg font-sky-serif text-night-text ${wide ? 'overflow-hidden' : 'overflow-y-auto overflow-x-hidden'}`}>
                    <div className={`mx-auto flex max-w-[1500px] flex-col ${wide ? 'h-full px-7' : 'min-h-full px-4'}`}>
                        <Chrome />

                        <div className={`relative z-20 ${wide ? '-mt-6' : 'mt-3'}`}>
                            <CoordinateLine
                                aeon={aeon}
                                epoch={epoch}
                                alpha={alphaDigits(solar)}
                                arc={solar.arc}
                                lambda={lunarPhase}
                                rho={rotation}
                                focus={focus}
                                onSelect={setFocus}
                            />
                            <p data-value="status" className={`m-0 mt-1 text-center text-[14px] italic ${solar.isNull ? 'text-[#f0958a]' : 'text-night-dim'}`}>
                                {solar.isNull ? (
                                    <>Null interval. Alignment pending, <span data-value="countdown" className="font-sky-mono not-italic tabular-nums">{countdownWords(solar.countdown)}</span></>
                                ) : 'Kinetic year'}
                            </p>
                        </div>

                        {wide ? (
                            <div className="flex min-h-0 flex-1 items-start gap-8 py-2">
                                <div className={COLUMN}>
                                    {sectorPanel}
                                    {observerPanel}
                                </div>
                                <motion.div {...appear(0.1)} className="min-h-0 min-w-0 flex-1 self-stretch">
                                    {dial}
                                </motion.div>
                                <div className={COLUMN}>
                                    {eventPanel}
                                    {moonPanel}
                                </div>
                            </div>
                        ) : (
                            <>
                                <motion.div {...appear(0.1)} className="mx-auto mt-3 aspect-square w-full max-w-[520px] shrink-0">
                                    {dial}
                                </motion.div>
                                <div className="mx-auto mt-4 flex w-full max-w-[520px] flex-col">
                                    {sectorPanel}
                                    {observerPanel}
                                    {eventPanel}
                                    {moonPanel}
                                </div>
                            </>
                        )}

                        <motion.p {...appear(0.85)} className="m-0 mt-auto shrink-0 py-4 text-center text-[14px]">
                            <Link to={`/help${search}`} className={LINK}>The manifesto</Link>
                        </motion.p>
                    </div>
                </div>
            </div>
        </MotionConfig>
    );
}
