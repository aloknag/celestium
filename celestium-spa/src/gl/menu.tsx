// The GPU landing's part of the Menu: settings, keys and credits. It lives in the lazy chunk, so the default
// landing never pays for it; Landing passes it to the Menu once the GPU scene is on screen.
import { useCallback, useSyncExternalStore } from 'react';
import type { ReactElement, RefObject } from 'react';
import type { GlSettings } from '../lib/glSettings';
import type { GlHandle } from './renderer';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night-sun';
const ROW = 'flex min-h-[44px] items-center justify-between gap-4 px-3.5 text-[15px] text-night-text';

interface SegmentProps<T extends string> {
    label: string;
    value: T;
    options: ReadonlyArray<{ value: T; text: string }>;
    onChange: (v: T) => void;
}

// Two or three exclusive choices on one row: a radio group of buttons (arrow keys of the Menu move between them).
function Segment<T extends string>({ label, value, options, onChange }: SegmentProps<T>): ReactElement {
    return (
        <li className={`${ROW} border-t border-[rgba(190,205,255,0.1)]`}>
            <span id={`gl-menu-${label}`}>{label}</span>
            <div role="radiogroup" aria-labelledby={`gl-menu-${label}`} className="inline-flex rounded-full border border-[rgba(190,205,255,0.18)] p-0.5">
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
        </li>
    );
}

const NONE: GlSettings = { mirror: false, tour: true };      // while there is no handle (the page fell back to Canvas 2D)
const noop = (): void => undefined;

export function GlMenuSection({ controlRef }: { controlRef: RefObject<GlHandle | null> }): ReactElement {
    // the handle is read inside the store callbacks, never during render
    const subscribe = useCallback((l: () => void) => controlRef.current?.subscribe(l) ?? noop, [controlRef]);
    const getSnapshot = useCallback(() => controlRef.current?.getSettings() ?? NONE, [controlRef]);
    const settings = useSyncExternalStore(subscribe, getSnapshot);
    const control = { setSetting: <K extends keyof GlSettings>(k: K, v: GlSettings[K]) => controlRef.current?.setSetting(k, v) };
    return (
        <>
            <Segment
                label="Earth"
                value={settings.mirror ? 'mirror' : 'physical'}
                options={[{ value: 'physical', text: 'Physical' }, { value: 'mirror', text: 'Mirrored' }]}
                onChange={v => control.setSetting('mirror', v === 'mirror')}
            />
        </>
    );
}
