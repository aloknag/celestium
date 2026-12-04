// What the Instrument writes and draws, from the numbers the existing hooks return. Pure: nothing here computes a
// coordinate. The formulas that also live in the old page (arc digits, tides, quarter hints) are the same ones.
import type { GeoState } from '../../hooks/useGeolocation';

export type Mode = 'STANDARD' | 'TRUE_SOLAR';

export const alphaDigits = (solar: { isNull: boolean; arc: string | null }): string =>
    solar.isNull ? 'NULL' : Math.floor(parseFloat(solar.arc || '0')).toString().padStart(3, '0');

export function tideWords(lunar: string): { spring: boolean; words: string } {
    const lp = parseInt(lunar, 10);
    const spring = lp <= 3 || (lp >= 12 && lp <= 18) || lp >= 27;
    return { spring, words: spring ? 'Spring tides, high' : 'Neap tides, moderate' };
}

export function phaseHint(lunar: string): string | null {
    const lp = parseInt(lunar, 10);
    if (lp === 0 || lp === 29) return 'New Moon';
    if (lp === 7) return 'First quarter';
    if (lp === 15) return 'Full Moon';
    if (lp === 22) return 'Last quarter';
    return null;
}

export const countdownWords = (countdown: string | null): string => (countdown ?? '').replace(/(\d+)([dhms])/g, '$1 $2');

export function coordinateWords(value: number | null, axis: 'lat' | 'lon'): string {
    if (value === null) return '—';
    const [positive, negative] = axis === 'lat' ? ['N', 'S'] : ['E', 'W'];
    return `${Math.abs(value).toFixed(4)}° ${value < 0 ? negative : positive}`;
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

export const sectorName = (sector: string): string => sentence(sector);

export function eventWords(event: { name: string; timeUntil: string; formattedDate: string }): { name: string; when: string; date: string } {
    const days = /^(\d+) DAYS$/.exec(event.timeUntil)?.[1];
    let when = event.timeUntil.toLowerCase();                    // "now"
    if (days === '0') when = 'less than a day away';
    else if (days !== undefined) when = `in ${days} ${days === '1' ? 'day' : 'days'}`;
    return {
        name: sentence(event.name),
        when,
        date: event.formattedDate === 'CURRENTLY VISIBLE' ? 'visible now' : event.formattedDate,
    };
}

// The calendar arc (a degree a day) against the Sun's true ecliptic longitude, the short way round.
export function sunGap(arc: string | null, sunLon: number): string | null {
    if (arc === null) return null;
    const gap = ((((parseFloat(arc) - sunLon + 540) % 360) + 360) % 360) - 180;
    if (Math.abs(gap) < 0.05) return 'Calendar and Sun agree';
    return `Calendar ${Math.abs(gap).toFixed(1)}° ${gap > 0 ? 'ahead of' : 'behind'} the Sun`;
}

export function locationWords(mode: Mode, geo: Pick<GeoState, 'latitude' | 'loading' | 'error' | 'permission'>): string {
    if (mode === 'STANDARD') {
        if (geo.permission === 'denied') return 'Location denied: staying on civil time';
        return geo.latitude === null ? 'Civil time needs no location' : 'Location set';
    }
    if (geo.loading) return 'Locating';
    if (geo.latitude !== null) return 'Location set';
    return geo.error ? `Location unavailable: ${geo.error}` : 'Waiting for a location';
}

export type SymbolKey = 'aeon' | 'epoch' | 'alpha' | 'lambda' | 'rho';

// where: the place on the flat dial; onSky: the place in the scene, when that differs.
export const SYMBOLS: ReadonlyArray<{ key: SymbolKey; glyph: string; name: string; definition: string; where: string; onSky?: string }> = [
    {
        key: 'aeon', glyph: 'Σ', name: 'Aeon',
        definition: 'Precession cycles since the Moon formed. Deep time: it does not move at human scales.',
        where: 'The star ring, which precession carries round once a cycle.',
    },
    {
        key: 'epoch', glyph: 'Ω', name: 'Epoch',
        definition: 'The angle of the axial precession, the Great Year. At 0° the axis is aligned with Polaris.',
        where: 'The star ring, against which the axis slowly turns.',
    },
    {
        key: 'alpha', glyph: 'α', name: 'Solar arc',
        definition: 'Days since the March equinox, a degree a day up to 360°. It replaces the month and the day.',
        where: 'The gold arc on the ring, from VE.',
    },
    {
        key: 'lambda', glyph: 'λ', name: 'Lunar phase',
        definition: 'The Moon’s phase in thirty steps: 00 is new, 15 is full.',
        where: 'The Moon at the centre.',
        onSky: 'The Moon on its ring around the Earth.',
    },
    {
        key: 'rho', glyph: 'ρ', name: 'Rotation',
        definition: 'The day’s turn, 0° to 360°. It replaces the clock; on true solar time 180° is the Sun on your meridian.',
        where: 'The hand on the inner circle.',
        onSky: 'Your meridian, drawn out from the Earth while ρ is chosen.',
    },
];

// The flat dial: a 600 × 600 drawing, 0° (the vernal equinox) at the top. Longitudes run as the scene's Earth setting
// has them: counter-clockwise seen from the north (physical), clockwise mirrored.
export const DIAL_CENTRE = 300;
export const DIAL_RING = 212;                 // the ecliptic ring's radius in that drawing: the scene's ring lands on it
const round = (v: number) => Math.round(v * 100) / 100;

export function polar(angle: number, r: number, mirrored: boolean): { x: number; y: number } {
    const a = ((mirrored ? angle : -angle) * Math.PI) / 180;
    return { x: round(DIAL_CENTRE + r * Math.sin(a)), y: round(DIAL_CENTRE - r * Math.cos(a)) };
}

// The arc from one angle onwards to another (to - from within 0..360), the way the dial runs.
export function arcPath(from: number, to: number, r: number, mirrored: boolean): string {
    const a = polar(from, r, mirrored);
    const b = polar(Math.min(to, from + 359.99), r, mirrored);
    return `M ${a.x} ${a.y} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} ${mirrored ? 1 : 0} ${b.x} ${b.y}`;
}

// The lit part of a Moon of radius r at the origin, for phase index 0..29. Waxing is lit on the right (northern view);
// waning is the same shape mirrored.
export function moonLitPath(index: number, r: number): { d: string; mirrored: boolean } {
    const elong = (((index % 30) + 30) % 30) * 12;
    const mirrored = elong > 180;
    const terminator = Math.cos(((mirrored ? 360 - elong : elong) * Math.PI) / 180) * r;
    const sweep = terminator >= 0 ? 0 : 1;
    return { d: `M 0 ${-r} A ${r} ${r} 0 0 1 0 ${r} A ${round(Math.abs(terminator))} ${r} 0 0 ${sweep} 0 ${-r} Z`, mirrored };
}
