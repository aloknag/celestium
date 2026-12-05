import { rectsOverlap } from './skyOverlayModel';
import type { Rect } from './skyOverlayModel';

// A phone crops the ecliptic ring at the sides in every view, and Stand tips it past the top or bottom, so a planet can be past a
// screen edge. Its name then stands at that edge, level with it, with an arrow toward it. Pure placement: where each name's box
// goes so that two never touch, none sits on the overlay text or on a stronger name (the Moon's, the Sun's sector), and none
// stands further from its planet than MARKER_SLIDE along the edge; on the top and bottom edges a name may also step inward, past
// the strip of text there. A name with no room within that is left out, not put where its planet is not.

export type Edge = 'left' | 'right' | 'top' | 'bottom';

export const MARKER_INSET = 18;     // a marker's box keeps this far in from the screen edge (a name needs 12, plus its 2 px pad)
export const MARKER_GAP = 5;        // clear space kept between a marker and anything else (the shared label pass pads each name by 2, so two must be 4 apart to stay)
export const MARKER_SLIDE = 200;    // how far along the edge, from the planet's own level, a marker may stand (a phone's readout is 170 px tall)
export const MARKER_INWARD = 180;   // how far in from the top or bottom edge a marker may step, past a strip of text; a side marker never steps in

// The side a point is past, the left or right one first at a corner; null when it is clear of the margin.
export function edgeBeyond(x: number, y: number, vw: number, vh: number, margin: number): Edge | null {
    return x < margin ? 'left' : x > vw - margin ? 'right' : y < margin ? 'top' : y > vh - margin ? 'bottom' : null;
}

// The marker's words: the arrow points the way the planet lies, off the screen (the left and right ones are read outward from the name).
export function markerText(edge: Edge, name: string): string {
    return edge === 'left' ? `◂ ${name}` : edge === 'right' ? `${name} ▸` : edge === 'top' ? `▴ ${name}` : `▾ ${name}`;
}

export interface MarkerIn {
    id: number;
    edge: Edge;
    x: number; y: number;       // where the planet is, CSS px (past the screen edge)
    w: number; h: number;       // the marker's box
    priority: number;           // lower stands first, level with its planet
}
export interface MarkerOut { id: number; cx: number; cy: number }

const widen = (r: Rect, g: number): Rect => ({ x0: r.x0 - g, y0: r.y0 - g, x1: r.x1 + g, y1: r.y1 + g });
const SLACK = 1e-6;             // a box placed exactly the gap from another is clear of it, whatever the rounding

export function placeMarkers(items: MarkerIn[], obstacles: Rect[], vw: number, vh: number): MarkerOut[] {
    const order = [...items].sort((a, b) => a.priority - b.priority || a.id - b.id);
    const taken: Rect[] = [];
    const out: MarkerOut[] = [];
    for (const it of order) {
        const upright = it.edge === 'left' || it.edge === 'right';          // on a vertical edge a marker slides up and down
        const near = it.edge === 'left' || it.edge === 'top';
        const long = upright ? it.h : it.w, deep = upright ? it.w : it.h;    // its size along the edge and across it
        const lo = MARKER_INSET + long / 2, hi = (upright ? vh : vw) - MARKER_INSET - long / 2;
        const ideal = Math.min(hi, Math.max(lo, upright ? it.y : it.x));
        const atEdge = near ? MARKER_INSET + deep / 2 : (upright ? vw : vh) - MARKER_INSET - deep / 2;
        const blocks = [...obstacles, ...taken];
        const boxAt = (t: number, c: number): Rect => (upright
            ? { x0: c - it.w / 2, x1: c + it.w / 2, y0: t - it.h / 2, y1: t + it.h / 2 }
            : { x0: t - it.w / 2, x1: t + it.w / 2, y0: c - it.h / 2, y1: c + it.h / 2 });
        const free = (r: Rect) => !blocks.some(o => rectsOverlap(widen(r, MARKER_GAP - SLACK), o));
        // Across the edge: at the edge first, then (top and bottom only) just clear of whatever lies along it, nearest the edge first.
        const depths = [atEdge];
        if (!upright) {
            const into = near ? 1 : -1;
            for (const o of blocks) {
                const c = near ? o.y1 + MARKER_GAP + deep / 2 : o.y0 - MARKER_GAP - deep / 2;
                if ((c - atEdge) * into > 0 && (c - atEdge) * into <= MARKER_INWARD) depths.push(c);
            }
            depths.sort((a, b) => (a - b) * into);
        }
        for (const c of depths) {
            // Along the edge: level with the planet, else just clear of what is in the way, the nearest such place.
            const spots = [ideal];
            for (const o of blocks) spots.push((upright ? o.y0 : o.x0) - MARKER_GAP - long / 2, (upright ? o.y1 : o.x1) + MARKER_GAP + long / 2);
            const spot = spots.filter(t => t >= lo && t <= hi && Math.abs(t - ideal) <= MARKER_SLIDE)
                .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))
                .find(t => free(boxAt(t, c)));
            if (spot === undefined) continue;
            taken.push(boxAt(spot, c));
            out.push(upright ? { id: it.id, cx: c, cy: spot } : { id: it.id, cx: spot, cy: c });
            break;
        }
    }
    return out;
}
