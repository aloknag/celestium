// The Moon's phase as the Earth sees it, for the glyph on the Moon's label. The camera of the GPU landing sits on the
// Sun's side of the Earth, so the Moon it draws is nearly full whatever the phase; the label shows what a person
// standing on the Earth would see, which is what the readout sentence ("waning crescent Moon") says.
//
// elongDeg is the Moon's ecliptic longitude minus the Sun's (0 new, 90 first quarter, 180 full, 270 last quarter),
// the same angle the sentence's phase word comes from (sky.ts). pinLatDeg is where the pin is: south of the equator
// the Moon is seen the other way up, so a waxing Moon is lit on its left.
export interface MoonGlyph {
    lit: number;           // lit fraction of the disc, 0..1
    waxing: boolean;       // growing (elongation under 180)
    flip: boolean;         // seen from the southern hemisphere
    litRight: boolean;     // is the lit limb on the right of the disc?
    terminator: number;    // where the terminator crosses the disc's centre line, 1 (new, on the lit limb) to -1 (full)
}

const RAD = Math.PI / 180;

export function moonGlyph(elongDeg: number, pinLatDeg: number): MoonGlyph {
    const e = ((elongDeg % 360) + 360) % 360;
    const waxing = e < 180;
    const flip = pinLatDeg < 0;
    return { lit: (1 - Math.cos(e * RAD)) / 2, waxing, flip, litRight: waxing !== flip, terminator: Math.cos(e * RAD) };
}

const num = (x: number) => String(Math.round(x * 1000) / 1000);

// The lit region in a disc of radius 1 centred on the origin (SVG, y down) for a lit RIGHT limb: the right half of the
// rim, then back along the terminator, an ellipse arc of half-width |terminator|. A glyph whose lit limb is on the
// left is this path mirrored (scale(-1 1)). '' when nothing is lit.
export function glyphPath(g: Pick<MoonGlyph, 'lit' | 'terminator'>): string {
    if (g.lit < 0.004) return '';
    const rim = 'M 0 -1 A 1 1 0 0 1 0 1';
    if (Math.abs(g.terminator) < 1e-9) return `${rim} L 0 -1 Z`;
    return `${rim} A ${num(Math.abs(g.terminator))} 1 0 0 ${g.terminator > 0 ? 0 : 1} 0 -1 Z`;
}
