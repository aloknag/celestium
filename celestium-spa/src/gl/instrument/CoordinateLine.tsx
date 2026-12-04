// The God String, Σ :: Ω . α . λ | ρ, as one line of rolling digits. Each symbol can be focused, tapped or hovered for
// its card (what it is, its value, where it is in the picture). Self-contained, so the landing can take it over later.
import { memo, useEffect, useRef } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { SlotCounter } from '../../components/common/SlotCounter';
import { SYMBOLS } from './model';
import type { SymbolKey } from './model';
import { FOCUS } from './style';

const SEPARATOR_AFTER: Partial<Record<SymbolKey, string>> = { aeon: '::', epoch: '.', alpha: '.', lambda: '|' };
const TONE: Record<SymbolKey, string> = {
    aeon: 'text-night-dim', epoch: 'text-night-dim', alpha: 'text-night-sun', lambda: 'text-night-moon', rho: 'text-night-moon',
};

interface Props {
    aeon: string;
    epoch: string;
    alpha: string;           // three digits, or NULL
    arc: string | null;      // the arc at full precision, for the card
    lambda: string;
    rho: string;
    focus: SymbolKey | null;
    onSky: boolean;          // the sky is the picture: say where things are on it
    onSelect: (key: SymbolKey | null) => void;
}

export const CoordinateLine = memo(function CoordinateLine({ aeon, epoch, alpha, arc, lambda, rho, focus, onSky, onSelect }: Props): ReactElement {
    const rootRef = useRef<HTMLDivElement>(null);

    // A press anywhere else closes the card (iOS does not focus a button on tap, so blur alone would not).
    useEffect(() => {
        if (!focus) return;
        const outside = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) onSelect(null);
        };
        document.addEventListener('pointerdown', outside);
        return () => document.removeEventListener('pointerdown', outside);
    }, [focus, onSelect]);

    const value: Record<SymbolKey, ReactNode> = {
        aeon,
        epoch,
        alpha: alpha === 'NULL' ? <span className="text-[#f0958a]">NULL</span> : <SlotCounter value={alpha} />,
        lambda: <SlotCounter value={lambda} />,
        rho: <><SlotCounter value={rho} /><span className="text-night-dim">°</span></>,
    };
    const spoken: Record<SymbolKey, string> = { aeon, epoch, alpha, lambda, rho: `${rho}°` };
    const live: Record<SymbolKey, string> = {
        aeon, epoch, alpha: arc === null ? 'NULL' : `${arc}°`, lambda: `${lambda} of 29`, rho: `${rho}°`,
    };
    const open = SYMBOLS.find(s => s.key === focus);
    const place = (s: (typeof SYMBOLS)[number]) => (onSky && s.onSky) || s.where;

    return (
        <div ref={rootRef} data-coordinate role="group" aria-label="Coordinate" className="relative shrink-0">
            <div className="flex items-start justify-center gap-[0.32em] whitespace-nowrap font-sky-mono text-[clamp(13px,min(4.3vw,5.2vh),34px)] tabular-nums leading-none">
                {SYMBOLS.map(s => (
                    <div key={s.key} className="contents">
                        <button
                            type="button"
                            data-symbol={s.key}
                            data-value={spoken[s.key]}
                            aria-label={`${s.glyph} ${s.name}, ${spoken[s.key]}`}
                            aria-describedby={`symbol-${s.key}`}
                            onFocus={() => onSelect(s.key)}
                            onBlur={() => onSelect(null)}
                            onClick={() => onSelect(s.key)}
                            onKeyDown={e => { if (e.key === 'Escape') onSelect(null); }}
                            onPointerEnter={e => { if (e.pointerType === 'mouse') onSelect(s.key); }}
                            onPointerLeave={e => { if (e.pointerType === 'mouse' && document.activeElement !== e.currentTarget) onSelect(null); }}
                            className={`flex min-h-[44px] min-w-[24px] cursor-help flex-col items-center gap-[0.25em] rounded-md px-[0.08em] pt-1 transition-colors ${FOCUS} ${TONE[s.key]} ${focus === s.key ? 'bg-[rgba(190,205,255,0.08)]' : ''}`}
                        >
                            <span className="flex h-[1.15em] items-center">{value[s.key]}</span>
                            <span aria-hidden="true" className={`font-sky-serif text-[max(12px,0.42em)] italic ${focus === s.key ? 'text-night-sun' : 'text-night-dim'}`}>{s.glyph}</span>
                        </button>
                        {SEPARATOR_AFTER[s.key] && (
                            <span aria-hidden="true" className="flex h-[1.15em] items-center pt-1 text-night-dim opacity-60">{SEPARATOR_AFTER[s.key]}</span>
                        )}
                    </div>
                ))}
            </div>

            {SYMBOLS.map(s => <span key={s.key} id={`symbol-${s.key}`} className="sr-only">{s.definition} {place(s)}</span>)}

            {open && (
                <div
                    aria-hidden="true"
                    data-card={open.key}
                    className="absolute left-1/2 top-[calc(100%+6px)] z-30 w-[min(340px,calc(100vw-32px))] -translate-x-1/2 rounded-2xl border border-[rgba(190,205,255,0.18)] bg-[#090d1a] p-4 text-left shadow-[0_18px_40px_rgba(0,0,0,0.5)]"
                >
                    <p className="m-0 text-[17px] text-night-text"><span className="italic text-night-sun">{open.glyph}</span> {open.name}</p>
                    <p className="m-0 mt-1 font-sky-mono text-[14px] tabular-nums text-night-text">{live[open.key]}</p>
                    <p className="m-0 mt-2 text-[14px] leading-[1.55] text-night-dim">{open.definition}</p>
                    <p className="m-0 mt-1.5 text-[14px] italic leading-[1.55] text-night-dim">{place(open)}</p>
                </div>
            )}
        </div>
    );
});
