// The wallpaper's words over the sky: the clock (on large screens with the wordmark, ρ and the date), the sentence and,
// while the pictures show, their credit, placed on the rects the framing keeps clear of (lib/wallpaperLayout.ts). Text
// only: nothing to click, no hints.
import type { CSSProperties, ReactElement } from 'react';

import { constellationAtLongitude } from '../lib/sky';
import type { SkySnapshot } from '../lib/sky';
import { formatClock, formatRho, titleCase } from '../lib/skyFormat';
import type { Rect } from '../lib/skyOverlayModel';
import type { WallpaperLayout } from '../lib/wallpaperLayout';
import { WALLPAPER_CREDIT } from './wallpaperCredit';

const DATE_FMT = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

const WallpaperCredit = ({ rect, centred }: { rect: Rect; centred: boolean }) => (
    <p data-sky="credit" style={box(rect)} className={`pointer-events-none z-10 m-0 flex flex-col justify-end font-sky-mono text-[9px] leading-[12px] text-night-dim opacity-70 ${centred ? 'text-center' : 'text-right'}`}>
        <span><CreditWords /></span>
    </p>
);

// A line break, where there is one, comes between the two works.
function CreditWords(): ReactElement {
    const [first, second] = WALLPAPER_CREDIT.split(' · ');
    return <><span className="whitespace-nowrap">{first} ·</span> <span className="whitespace-nowrap">{second}</span></>;
}

const box = (r: Rect): CSSProperties => ({ position: 'absolute', left: r.x0, top: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0 });

export function WallpaperOverlay({ snapshot, layout, pictures }: { snapshot: SkySnapshot | null; layout: WallpaperLayout; pictures: boolean }): ReactElement {
    const clock = snapshot ? formatClock(snapshot.dayFrac) : null;
    const name = (lon: number | undefined) => (lon === undefined ? '—' : titleCase(constellationAtLongitude(lon)));
    return (
        <div className="gl-root">
            <div data-sky="readout" style={box(layout.readout)} className={`pointer-events-none z-10 font-sky-mono tabular-nums [text-shadow:0_2px_18px_rgba(0,0,0,0.6)] ${layout.centred ? 'text-center' : ''}`}>
                {!layout.compact && (
                    <div data-sky="wordmark" className="mb-[18px] text-xs uppercase leading-none tracking-[0.55em] text-night-dim">
                        Celestium : <span>Live sky</span>
                    </div>
                )}
                <div style={{ fontSize: layout.clockPx }} className={`whitespace-nowrap text-night-text ${layout.compact ? 'leading-[1.25]' : 'leading-none'}`}>
                    <span>{clock ? clock.time : '--:--:--'}</span>
                    <span className="ml-[0.25em] text-[0.4em] text-night-dim">{clock ? clock.ampm : '--'}</span>
                </div>
                {!layout.compact && (
                    <>
                        <div className="mt-1.5 text-[19px] text-night-sun">
                            <span className="mr-[0.3em] italic text-night-dim">ρ</span>
                            <span>{snapshot ? formatRho(snapshot.dayFrac) : '000'}</span>
                            <span className="text-night-dim">°</span>
                        </div>
                        <div className="mt-1 text-xs tracking-[0.12em] text-night-dim">{snapshot ? DATE_FMT.format(snapshot.date) : '—'}</div>
                    </>
                )}
            </div>

            <p data-sky="sentence" style={{ ...box(layout.sentence), fontSize: layout.sentencePx }} className="pointer-events-none z-10 m-0 flex flex-col justify-end text-center leading-[1.7] text-night-dim [text-shadow:0_2px_14px_rgba(0,0,0,0.7)]">
                <span>
                    <span className="italic text-night-sun">Sun in <b className="font-semibold">{name(snapshot?.sky.sunLon)}</b></span>
                    {' · '}
                    <span className="italic text-night-moon">
                        <b className="font-semibold">{snapshot ? snapshot.sky.phaseWord : '—'}</b> Moon in{' '}
                        <b className="font-semibold">{name(snapshot?.sky.moonLon)}</b>
                    </span>
                    {' · '}
                    <span className="text-night-text"><b className="font-semibold">{name(snapshot?.meridianLon)}</b> overhead</span>
                </span>
            </p>
            {pictures && <WallpaperCredit rect={layout.credit} centred={layout.compact} />}
        </div>
    );
}
