// The flat dial: the star ring with its 13 sectors, the calendar arc from the March equinox with the true Sun beside
// it, the Moon, and the day's hand. The permanent picture where the GPU scene is not available.
import { memo } from 'react';
import type { ReactElement } from 'react';

import { constellationSectors } from '../../lib/sky';
import { arcPath, moonLitPath, phaseHint, polar } from './model';
import type { SymbolKey } from './model';

const SECTORS = constellationSectors();
const SEASONS = [
    { at: 0, label: 'VE', name: 'Vernal equinox' },
    { at: 90, label: 'SS', name: 'Summer solstice' },
    { at: 180, label: 'AE', name: 'Autumnal equinox' },
    { at: 270, label: 'WS', name: 'Winter solstice' },
];
const R = { names: 266, sectorFrom: 244, sectorTo: 256, ring: 212, seasonLabel: 233, day: 142, moon: 36 };
// Label sizes in the 600 × 600 drawing; a narrow screen shrinks the drawing, so it takes the larger set.
// gap: how far out the "+5.4°" sits; larger words need to stand further in to clear the true Sun.
const SIZE = { name: 14, here: 16, mark: 13, gap: 182 };
const LARGE = { name: 20, here: 23, mark: 18, gap: 170 };

const HAIR = 'rgba(190,205,255,0.24)';
const SUN = '#ffce8a';
const NULL_RED = '#f0958a';
const DIM = '#97a0bd';
const TEXT = '#dfe6f5';
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

// What stays bright for each focused symbol (everything when none is).
const lit = (focus: SymbolKey | null, ...keys: SymbolKey[]) =>
    ({ opacity: focus === null || keys.includes(focus) ? 1 : 0.3, transition: 'opacity 0.3s ease-out' });

function line(angle: number, from: number, to: number, stroke: string, width = 1) {
    const a = polar(angle, from);
    const b = polar(angle, to);
    return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={stroke} strokeWidth={width} />;
}

function Label({ angle, r, fill, size, children }: { angle: number; r: number; fill: string; size: number; children: string }) {
    const p = polar(angle, r);
    return <text x={p.x} y={p.y} fill={fill} fontSize={size} fontFamily={MONO} textAnchor="middle" dominantBaseline="central">{children}</text>;
}

interface FaceProps {
    arc: number | null;          // calendar α in degrees; null in the Null Interval
    sunLon: number;              // the Sun's true ecliptic longitude
    sector: string;              // as useConstellation names it
    lunar: string;
    countdown: string | null;    // short, in the Null Interval
    focus: SymbolKey | null;
    large: boolean;
}

const Face = memo(function Face({ arc, sunLon, sector, lunar, focus, large }: Omit<FaceProps, 'countdown'>) {
    const size = large ? LARGE : SIZE;
    const moon = moonLitPath(parseInt(lunar, 10), R.moon);
    const hint = phaseHint(lunar);
    const gap = arc === null ? null : ((((arc - sunLon + 540) % 360) + 360) % 360) - 180;
    const sun = polar(sunLon, R.ring);
    return (
        <>
            <g style={lit(focus, 'aeon', 'epoch', 'alpha')}>
                {SECTORS.map(s => {
                    const here = s.name === sector;
                    return (
                        <g key={s.name}>
                            <title>{s.name.charAt(0) + s.name.slice(1).toLowerCase()}</title>
                            {line(s.start, R.sectorFrom, R.sectorTo, here ? SUN : HAIR)}
                            <Label angle={s.mid} r={R.names} fill={here ? TEXT : DIM} size={here ? size.here : size.name}>
                                {s.abbr.charAt(0) + s.abbr.slice(1).toLowerCase()}
                            </Label>
                        </g>
                    );
                })}
            </g>

            <g style={lit(focus, 'alpha', 'aeon', 'epoch')}>
                <circle cx={300} cy={300} r={R.ring} fill="none" stroke={arc === null ? NULL_RED : HAIR} strokeDasharray={arc === null ? '3 7' : undefined} />
                {SEASONS.map(m => (
                    <g key={m.label}>
                        <title>{`${m.name}, ${m.at}°`}</title>
                        {line(m.at, R.ring - 7, R.ring + 7, DIM)}
                        <Label angle={m.at} r={R.seasonLabel} fill={DIM} size={size.mark}>{m.label}</Label>
                    </g>
                ))}
            </g>

            <g style={lit(focus, 'alpha')}>
                {arc !== null && (
                    <g data-arc={arc}>
                        <path d={arcPath(0, arc, R.ring)} fill="none" stroke={SUN} strokeWidth={2.5} strokeLinecap="round" />
                        {line(arc, R.ring - 10, R.ring + 10, SUN, 2)}
                    </g>
                )}
                <g data-true-sun={sunLon.toFixed(1)}>
                    <title>{`True Sun, ${sunLon.toFixed(1)}°`}</title>
                    <circle cx={sun.x} cy={sun.y} r={12} fill={SUN} opacity={0.18} />
                    <circle cx={sun.x} cy={sun.y} r={7} fill={SUN} />
                </g>
                {gap !== null && Math.abs(gap) >= 0.05 && (
                    <Label angle={sunLon + gap / 2} r={size.gap} fill={SUN} size={size.mark}>{`${gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(1)}°`}</Label>
                )}
            </g>

            <g style={lit(focus, 'rho')}>
                <circle cx={300} cy={300} r={R.day} fill="none" stroke={HAIR} strokeDasharray="2 6" />
                {Array.from({ length: 12 }, (_, i) => <g key={i}>{line(i * 30, R.day - 6, R.day, HAIR)}</g>)}
            </g>

            <g style={lit(focus, 'lambda')}>
                <circle cx={300} cy={300} r={R.moon} fill="#141a2e" stroke={HAIR} />
                <path d={moon.d} transform={`translate(300 300)${moon.mirrored ? ' scale(-1 1)' : ''}`} fill="#e8ecf5" />
                {hint && <text x={300} y={300 + R.moon + 22} fill={DIM} fontSize={size.mark} fontFamily={MONO} textAnchor="middle">{hint}</text>}
            </g>
        </>
    );
});

const Hand = memo(function Hand({ rho, focus }: { rho: number; focus: SymbolKey | null }) {
    const from = polar(rho, R.moon + 6);
    const tip = polar(rho, R.day);
    return (
        <g data-hand={rho} style={lit(focus, 'rho')}>
            <line x1={from.x} y1={from.y} x2={tip.x} y2={tip.y} stroke="rgba(232,236,245,0.45)" />
            <circle cx={tip.x} cy={tip.y} r={5} fill="#e8ecf5" />
        </g>
    );
});

// In the Null Interval the ring reads NULL; drawn last, with a dark edge, so the hand passes behind the words.
function NullWords({ countdown, large }: { countdown: string; large: boolean }) {
    return (
        <g fill={NULL_RED} stroke="#05070f" strokeWidth={6} paintOrder="stroke" fontFamily={MONO} textAnchor="middle">
            <text x={300} y={226} fontSize={26} letterSpacing={6}>NULL</text>
            <text x={300} y={394} fontSize={large ? LARGE.name : SIZE.name}>{`alignment pending, ${countdown}`}</text>
        </g>
    );
}

export function FlatDial({ rho, countdown, ...face }: FaceProps & { rho: number }): ReactElement {
    const said = face.arc === null
        ? 'Dial: Null Interval, no calendar arc.'
        : `Dial: calendar arc ${Math.floor(face.arc)}° from the March equinox, true Sun at ${face.sunLon.toFixed(1)}°.`;
    return (
        <svg
            data-dial
            viewBox="0 0 600 600"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={`${said} Moon phase ${face.lunar} of 29. Ring marks: VE vernal equinox, SS summer solstice, AE autumnal equinox, WS winter solstice.`}
            className="block h-full w-full"
        >
            <Face {...face} />
            <Hand rho={rho} focus={face.focus} />
            {face.arc === null && <NullWords countdown={countdown ?? ''} large={face.large} />}
        </svg>
    );
}
