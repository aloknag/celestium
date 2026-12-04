// The Instrument's annotations around the dial: sector, observer, next event, Moon. Hairlines, no boxes. On a narrow
// screen each is a section that opens on a tap. They take plain values, so the day's turn does not re-render them.
import { memo, useId, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { motion } from 'framer-motion';

import { useCosmicEvent } from '../../hooks/useCosmicEvent';
import { constellationAtLongitude } from '../../lib/sky';
import type { Place } from '../../lib/skyMySky';
import { coordinateWords, eventWords, locationWords, moonLitPath, phaseHint, sectorName, sunGap, tideWords } from './model';
import type { Mode } from './model';
import { FOCUS, LINK, RULE } from './style';

export interface SectionProps {
    wide: boolean;          // wide screens show every section open
    reduced: boolean;       // prefers-reduced-motion: no ignition
}

const Num = ({ children }: { children: ReactNode }) => <span className="font-sky-mono tabular-nums">{children}</span>;

function Section({ name, summary, wide, reduced, delay, children }: SectionProps & {
    name: string; summary: string; delay: number; children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const id = useId();
    const shown = wide || open;
    return (
        <motion.section
            data-section={name}
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduced ? 0 : 0.7, delay: reduced ? 0 : delay }}
            aria-labelledby={`${id}-name`}
            className={`${RULE} ${wide ? 'pt-3' : ''}`}
        >
            <h2 id={`${id}-name`} className="m-0 text-[15px] font-normal text-night-dim">
                {wide ? name : (
                    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)} className={`flex min-h-[48px] w-full items-center gap-4 text-left ${FOCUS}`}>
                        <span className="shrink-0">{name}</span>
                        <span className="ml-auto truncate text-night-text">{summary}</span>
                        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 ${open ? 'rotate-180' : ''}`}>
                            <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </button>
                )}
            </h2>
            <div id={id} hidden={!shown} className={wide ? 'pt-1.5' : 'pb-4'}>{children}</div>
        </motion.section>
    );
}

export const SectorPanel = memo(function SectorPanel({ sector, season, arc, sunLon, ...section }: SectionProps & {
    sector: string; season: string; arc: string | null; sunLon: number;
}) {
    const gap = sunGap(arc, sunLon);
    return (
        <Section name="Sector" summary={sectorName(sector)} delay={0.25} {...section}>
            <p data-value="sector" className={`m-0 text-[26px] italic leading-tight ${arc === null ? 'text-night-dim' : 'text-night-sun'}`}>{sectorName(sector)}</p>
            <p data-value="season" className="m-0 mt-1 text-[14px] text-night-dim">{season}</p>
            <p data-value="true-sun" className="m-0 mt-2.5 text-[14px] leading-[1.6]">
                True Sun at <Num>{sunLon.toFixed(1)}°</Num>, in {sectorName(constellationAtLongitude(sunLon))}
            </p>
            {gap && <p data-value="gap" className="m-0 text-[14px] leading-[1.6]">{gap}</p>}
            <p className="m-0 mt-1.5 text-[13px] leading-[1.55] text-night-dim">
                The calendar counts a degree a day; the Sun keeps its own uneven pace.
            </p>
        </Section>
    );
});

interface ObserverProps extends SectionProps {
    mode: Mode;
    latitude: number | null;
    longitude: number | null;
    loading: boolean;
    error: string | null;
    permission: 'prompt' | 'granted' | 'denied';
    place: Place | null;                       // whose location the pin on the sky shows, when the sky is up
    onSelectMode: (mode: Mode) => void;
    onLocate: () => void;
    onManual: (latitude: number, longitude: number) => void;
}

const PIN_WORDS: Record<Place, string> = {
    default: 'The pin on the sky is Paris, the default.',
    pin: 'The pin on the sky comes from the link.',
    mine: 'The pin on the sky is where you are.',
};

const MODES: ReadonlyArray<{ mode: Mode; text: string }> = [{ mode: 'STANDARD', text: 'Civil' }, { mode: 'TRUE_SOLAR', text: 'True solar' }];

export const ObserverPanel = memo(function ObserverPanel({
    mode, latitude, longitude, loading, error, permission, place, onSelectMode, onLocate, onManual, ...section
}: ObserverProps) {
    const [byHand, setByHand] = useState(false);
    const [typed, setTyped] = useState({ lat: '', lon: '' });
    const confirm = () => {
        const lat = parseFloat(typed.lat);
        const lon = parseFloat(typed.lon);
        if (!isNaN(lat) && !isNaN(lon)) {          // the same rule as the old manual override
            onManual(lat, lon);
            setByHand(false);
        }
    };
    const used = mode === 'TRUE_SOLAR' && latitude !== null;
    const input = `mt-1 w-full rounded-md border border-[rgba(190,205,255,0.25)] bg-transparent px-2 py-1.5 font-sky-mono text-[16px] text-night-text ${FOCUS}`;
    return (
        <Section name="Observer" summary={MODES.find(m => m.mode === mode)!.text} delay={0.4} {...section}>
            <div role="group" aria-label="Time" className="inline-flex rounded-full border border-[rgba(190,205,255,0.18)] p-0.5">
                {MODES.map(m => (
                    <button
                        key={m.mode}
                        type="button"
                        data-mode={m.mode}
                        aria-pressed={mode === m.mode}
                        onClick={() => onSelectMode(m.mode)}
                        className={`min-h-[40px] rounded-full px-3.5 font-sky-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${FOCUS} ${
                            mode === m.mode ? 'bg-[rgba(255,206,138,0.14)] text-night-sun' : 'text-night-dim hover:text-night-text'
                        }`}
                    >
                        {m.text}
                    </button>
                ))}
            </div>

            <dl className="m-0 mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
                <dt className="text-night-dim">Latitude</dt>
                <dd data-value="lat" className={`m-0 text-right font-sky-mono tabular-nums ${used ? 'text-night-moon' : 'text-night-dim'}`}>{coordinateWords(latitude, 'lat')}</dd>
                <dt className="text-night-dim">Longitude</dt>
                <dd data-value="lon" className={`m-0 text-right font-sky-mono tabular-nums ${used ? 'text-night-moon' : 'text-night-dim'}`}>{coordinateWords(longitude, 'lon')}</dd>
            </dl>

            <p role="status" data-value="location" className="m-0 mt-2 text-[13px] italic leading-[1.55] text-night-dim">
                {locationWords(mode, { latitude, loading, error, permission })}
            </p>
            {latitude === null && place !== null && (
                <p data-value="pin" className="m-0 text-[13px] leading-[1.55] text-night-dim">{PIN_WORDS[place]}</p>
            )}

            {mode === 'TRUE_SOLAR' && (byHand ? (
                <form className="mt-2" onSubmit={e => { e.preventDefault(); confirm(); }}>
                    <div className="grid grid-cols-2 gap-3 text-[13px] text-night-dim">
                        <label>
                            Latitude, north positive
                            <input type="number" step="any" value={typed.lat} onChange={e => setTyped(t => ({ ...t, lat: e.target.value }))} className={input} />
                        </label>
                        <label>
                            Longitude, east positive
                            <input type="number" step="any" value={typed.lon} onChange={e => setTyped(t => ({ ...t, lon: e.target.value }))} className={input} />
                        </label>
                    </div>
                    <div className="mt-2 flex gap-5 text-[14px]">
                        <button type="submit" className={`min-h-[40px] ${LINK}`}>Set location</button>
                        <button type="button" onClick={() => setByHand(false)} className={`min-h-[40px] ${LINK}`}>Cancel</button>
                    </div>
                </form>
            ) : (
                <div className="mt-1 flex gap-5 text-[14px]">
                    {latitude === null && <button type="button" onClick={onLocate} className={`min-h-[40px] ${LINK}`}>Locate</button>}
                    <button type="button" onClick={() => setByHand(true)} className={`min-h-[40px] ${LINK}`}>Enter by hand</button>
                </div>
            ))}
        </Section>
    );
});

export const EventPanel = memo(function EventPanel({ latitude, longitude, ...section }: SectionProps & {
    latitude: number | null; longitude: number | null;
}) {
    const event = useCosmicEvent(latitude, longitude);
    const words = event && eventWords(event);
    return (
        <Section name="Next event" summary={words ? words.when : ''} delay={0.55} {...section}>
            {words ? (
                <>
                    <p data-value="event-name" className="m-0 text-[19px] leading-snug">{words.name}</p>
                    <p data-value="event-when" className="m-0 mt-1 font-sky-mono text-[14px] tabular-nums text-night-sun">{words.when}</p>
                    <p data-value="event-date" className="m-0 mt-0.5 font-sky-mono text-[12px] tabular-nums text-night-dim">{words.date}</p>
                </>
            ) : (
                <p className="m-0 text-[14px] text-night-dim">Finding the next event</p>
            )}
            {latitude === null && <p className="m-0 mt-2 text-[13px] leading-[1.55] text-night-dim">Eclipses are included once a location is set.</p>}
        </Section>
    );
});

export const MoonPanel = memo(function MoonPanel({ lunar, ...section }: SectionProps & { lunar: string }): ReactElement {
    const index = parseInt(lunar, 10);
    const moon = moonLitPath(index, 10);
    const tide = tideWords(lunar);
    const phase = phaseHint(lunar) ?? (index < 15 ? 'waxing' : 'waning');
    return (
        <Section name="Moon" summary={`${lunar} of 29`} delay={0.7} {...section}>
            <div className="flex items-center gap-4">
                <svg width="52" height="52" viewBox="-11 -11 22 22" aria-hidden="true" className="shrink-0">
                    <circle r="10" fill="#141a2e" stroke="rgba(190,205,255,0.24)" strokeWidth="0.4" />
                    <path d={moon.d} transform={moon.mirrored ? 'scale(-1 1)' : undefined} fill="#e8ecf5" />
                </svg>
                <div>
                    <p data-value="phase" className="m-0 text-[15px]">Phase <Num>{lunar}</Num> of 29, {phase}</p>
                    <p data-value="tide" className="m-0 mt-1 text-[14px] text-night-dim">{tide.words}</p>
                </div>
            </div>
        </Section>
    );
});
