// The GPU landing's part of the Menu: settings, the Wanderers, keys and credits. It lives in the lazy chunk, so the default
// landing never pays for it; Landing passes it to the Menu once the GPU scene is on screen. Each row is a
// <li className="gl-root"> around a <div>: the classes inside come from the lazy stylesheet, scoped under .gl-root.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { ReactElement, RefObject } from 'react';
import type { GlSettings, GlUiState } from '../lib/glSettings';
import type { Wanderer } from '../lib/skyPlanets';
import { formatWanderer, wandererLabel } from '../lib/skyWanderers';
import { CREDITS } from './credits';
import type { GlHandle } from './renderer';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night-sun';
const ROW = 'flex min-h-[44px] items-center justify-between gap-4 px-3.5 text-[15px] text-night-text';
const RULE = 'border-t border-[rgba(190,205,255,0.1)]';
const idOf = (label: string) => `gl-menu-${label.replace(/\s+/g, '-')}`;     // an id may not hold a space, or aria-labelledby reads it as two

interface SegmentProps<T extends string> {
    label: string;
    value: T;
    options: ReadonlyArray<{ value: T; text: string }>;
    onChange: (v: T) => void;
}

// Two or three exclusive choices on one row: a radio group of buttons (the Menu's arrow keys move between them).
function Segment<T extends string>({ label, value, options, onChange }: SegmentProps<T>): ReactElement {
    return (
        <li className="gl-root">
          <div className={`${ROW} ${RULE}`}>
            <span id={idOf(label)}>{label}</span>
            <div role="radiogroup" aria-labelledby={idOf(label)} className="inline-flex rounded-full border border-[rgba(190,205,255,0.18)] p-0.5">
                {options.map(o => {
                    const on = o.value === value;
                    return (
                        <button
                            key={o.value}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            data-menu-item
                            onClick={() => onChange(o.value)}
                            className={`min-h-[36px] rounded-full px-3 font-sky-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${FOCUS} ${
                                on ? 'bg-[rgba(255,206,138,0.14)] text-night-sun' : 'text-night-dim hover:text-night-text'
                            }`}
                        >
                            {o.text}
                        </button>
                    );
                })}
            </div>
          </div>
        </li>
    );
}

// One on-or-off setting: a switch (the key that does the same is shown next to the name).
function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }): ReactElement {
    return (
        <li className="gl-root">
          <div className={`${ROW} ${RULE}`}>
            <span id={idOf(label)}>
                {label}
                {hint && <kbd className="ml-2 font-sky-mono text-[10px] uppercase tracking-[0.12em] text-night-dim">{hint}</kbd>}
            </span>
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-labelledby={idOf(label)}
                data-menu-item
                onClick={() => onChange(!checked)}
                className={`relative h-[26px] w-[46px] rounded-full border transition-colors ${FOCUS} ${
                    checked ? 'border-[rgba(255,206,138,0.55)] bg-[rgba(255,206,138,0.2)]' : 'border-[rgba(190,205,255,0.2)] bg-[rgba(190,205,255,0.06)]'
                }`}
            >
                <span
                    aria-hidden="true"
                    className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all motion-reduce:transition-none ${
                        checked ? 'left-[24px] bg-night-sun' : 'left-[3px] bg-night-dim'
                    }`}
                />
            </button>
          </div>
        </li>
    );
}

const NO_ROWS: Wanderer[] = [];
const noop = (): void => undefined;
const everySecond = (l: () => void): (() => void) => { const id = window.setInterval(l, 1000); return () => window.clearInterval(id); };

// The five planets as the sky stands at the instant on screen (a scrub or a pause included), asked again each second while
// the Menu is open. Choosing a row rings that planet on the sky for a few seconds and closes the Menu: the same way as
// Escape, which also gives focus back to the Menu button.
function Wanderers({ controlRef }: { controlRef: RefObject<GlHandle | null> }): ReactElement {
    const rows = useSyncExternalStore(everySecond, useCallback(() => controlRef.current?.wanderers() ?? NO_ROWS, [controlRef]));
    return (
        <>
            <li className="gl-root">
              <div className={`${RULE} px-3.5 pb-1 pt-3`}>
                <p className="m-0 font-sky-mono text-[10px] uppercase tracking-[0.28em] text-night-dim">Wanderers</p>
              </div>
            </li>
            {rows.map(w => {
                const t = formatWanderer(w);
                return (
                    <li key={w.name} className="gl-root">
                        <button
                            type="button"
                            data-menu-item
                            data-wanderer={w.name}
                            aria-label={w.below ? `${wandererLabel(w)}, ${w.below}` : wandererLabel(w)}
                            onClick={() => {
                                controlRef.current?.highlight(w.name);
                                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
                            }}
                            className={`block w-full min-w-[262px] rounded-[11px] px-3.5 py-2 text-left transition-colors hover:bg-[rgba(190,205,255,0.08)] focus-visible:bg-[rgba(190,205,255,0.08)] ${FOCUS}`}
                        >
                            <span className="flex items-baseline justify-between gap-3">
                                <span className="text-[15px] text-night-text">
                                    {t.name}
                                    {t.retro && <span className="ml-2 rounded-full border border-[rgba(255,206,138,0.5)] px-1.5 py-px align-[1px] font-sky-mono text-[9px] uppercase tracking-[0.14em] text-night-sun">retro</span>}
                                </span>
                                <span className="font-sky-mono text-[11px] uppercase tracking-[0.1em] text-night-dim">{t.constellation}</span>
                            </span>
                            <span className="mt-1 flex items-baseline justify-between gap-3 font-sky-mono text-[11px] text-night-dim">
                                <span>{t.distance}</span>
                                <span>{t.mag}</span>
                            </span>
                            <span className="mt-0.5 block text-[12px] text-night-dim">{w.below ?? t.sky}</span>
                        </button>
                    </li>
                );
            })}
        </>
    );
}

// A line of explanation under a row.
function Note({ children }: { children: string }): ReactElement {
    return (
        <li className="gl-root">
          <p className="m-0 px-3.5 pb-2.5 text-[12px] leading-snug text-night-dim">{children}</p>
        </li>
    );
}

// My Sky's pin: the location is asked for only when this is tapped, and kept only until the page closes.
function Location({ place, locating, onAsk }: { place: GlUiState['place']; locating: GlUiState['locating']; onAsk: () => void }): ReactElement {
    const text = locating === 'asking' ? 'Asking…' : place === 'mine' ? 'Using your location' : 'Use my location';
    return (
        <>
            <li className="gl-root">
              <div className={`${RULE} px-1.5 py-1`}>
                <button
                    type="button"
                    data-menu-item
                    data-sky="locate"
                    aria-disabled={locating === 'asking'}
                    onClick={onAsk}
                    className={`block min-h-[40px] w-full rounded-[11px] px-2 text-left text-[15px] text-night-text transition-colors hover:bg-[rgba(190,205,255,0.08)] ${FOCUS}`}
                >
                    {text}
                </button>
              </div>
            </li>
            {locating === 'denied' && <Note>Location not shared: the pin stays where it was.</Note>}
        </>
    );
}

const KEYS: ReadonlyArray<readonly [string, string]> = [
    ['← →', 'turn time, hold to go faster'],
    ['N', 'ease back to now'],
    ['Space', 'pause on this moment'],
    ['M', 'open or close this menu'],
];

function Keys({ mySky }: { mySky: boolean }): ReactElement {
    return (
        <li className="gl-root">
          <div className={`${RULE} px-3.5 py-3`}>
            <p className="m-0 font-sky-mono text-[10px] uppercase tracking-[0.28em] text-night-dim">Keys</p>
            <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5 text-[13px] text-night-dim">
                {(mySky ? [...KEYS, ['Shift ← → ↑ ↓', 'look around'] as const] : KEYS).map(([k, what]) => (
                    <div key={k} className="contents">
                        <dt><kbd className="font-sky-mono text-[12px] text-night-text">{k}</kbd></dt>
                        <dd className="m-0">{what}</dd>
                    </div>
                ))}
            </dl>
          </div>
        </li>
    );
}

// Who made what: ESO (CC BY 4.0, with a link to the licence), NASA, HEASARC, what was changed in each, and a note that the clouds are procedural.
export function Credits(): ReactElement {
    return (
        <li className="gl-root">
          <div className={`${RULE} px-3.5 py-3`}>
            <p className="m-0 font-sky-mono text-[10px] uppercase tracking-[0.28em] text-night-dim">Credits</p>
            <ul className="m-0 mt-2 list-none space-y-2 p-0 text-[13px] leading-snug text-night-dim">
                {CREDITS.map(c => (
                    <li key={c.assets.join()}>
                        <span className="text-night-text">{c.what}</span>
                        {c.by && <span>{': '}{c.by}</span>}
                        {c.licence && (
                            <>
                                {', '}
                                <a
                                    href={c.licence.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={`text-night-sun underline underline-offset-2 ${FOCUS}`}
                                >
                                    {c.licence.name}
                                </a>
                            </>
                        )}
                        {c.changes && <span>{'. Changes: '}{c.changes}{'.'}</span>}
                        {c.note && <span>{': '}{c.note}</span>}
                    </li>
                ))}
            </ul>
          </div>
        </li>
    );
}

const NONE: GlUiState = { mirror: false, tour: true, paused: false, away: null, place: 'default', locating: 'idle' };      // while there is no handle (the page fell back to Canvas 2D)

export function GlMenuSection({ controlRef }: { controlRef: RefObject<GlHandle | null> }): ReactElement {
    // The Menu is the way to the Instrument: opening it fetches that chunk, so the move does not wait on the network.
    useEffect(() => { void import('./instrument/pages'); }, []);
    // the handle is read inside the store callbacks, never during render
    const subscribe = useCallback((l: () => void) => controlRef.current?.subscribe(l) ?? noop, [controlRef]);
    const getSnapshot = useCallback(() => controlRef.current?.getUi() ?? NONE, [controlRef]);
    const ui = useSyncExternalStore(subscribe, getSnapshot);
    const set = <K extends keyof GlSettings>(k: K, v: GlSettings[K]) => controlRef.current?.setSetting(k, v);
    return (
        <>
            <Segment
                label="Earth"
                value={ui.mirror ? 'mirror' : 'physical'}
                options={[{ value: 'physical', text: 'Physical' }, { value: 'mirror', text: 'Mirrored' }]}
                onChange={v => set('mirror', v === 'mirror')}
            />
            {ui.away && <Note>{`Not used in ${ui.away === 'mysky' ? 'My Sky' : 'System'}: the sky is shown as it is.`}</Note>}
            <Switch label="Auto tour" checked={ui.tour} onChange={on => set('tour', on)} />
            <Switch label="Pause" hint="Space" checked={ui.paused} onChange={() => controlRef.current?.togglePause()} />
            <Location place={ui.place} locating={ui.locating} onAsk={() => controlRef.current?.locate()} />
            <Wanderers controlRef={controlRef} />
            <Keys mySky={ui.away === 'mysky'} />
            <Credits />
        </>
    );
}
