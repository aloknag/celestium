import { rectsOverlap } from './skyOverlayModel';
import type { Rect } from './skyOverlayModel';

// A phone crops the ecliptic ring at the sides in every view, so a planet can be past the screen edge. Its name then stands at that
// edge, level with it, with an arrow toward it. Pure placement: where each name's box goes along its edge so that two never touch,
// none sits on the overlay text or on a stronger name (the Moon's, the Sun's sector), and none stands further from its planet than
// MARKER_SLIDE; a name with no room within that is left out, not put where its planet is not.

export type Edge = 'left' | 'right' | 'top' | 'bottom';

export const MARKER_INSET = 18;     // a marker's box keeps this far in from the screen edge (a name needs 12, plus its 2 px pad)
export const MARKER_GAP = 5;        // clear space kept between a marker and anything else (the shared label pass pads each name by 2, so two must be 4 apart to stay)
export const MARKER_SLIDE = 200;    // how far along the edge, from the planet's own level, a marker may stand (a phone's readout is 170 px tall)
const STEP = 2;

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

export function placeMarkers(items: MarkerIn[], obstacles: Rect[], vw: number, vh: number): MarkerOut[] {
    const order = [...items].sort((a, b) => a.priority - b.priority || a.id - b.id);
    const taken: Rect[] = [];
    const out: MarkerOut[] = [];
    for (const it of order) {
        const upright = it.edge === 'left' || it.edge === 'right';          // on a vertical edge a marker slides up and down
        const half = (upright ? it.h : it.w) / 2;
        const lo = MARKER_INSET + half, hi = (upright ? vh : vw) - MARKER_INSET - half;
        const raw = upright ? it.y : it.x;
        const ideal = Math.min(hi, Math.max(lo, raw));
        const fixed = it.edge === 'left' ? MARKER_INSET + it.w / 2 : it.edge === 'right' ? vw - MARKER_INSET - it.w / 2
            : it.edge === 'top' ? MARKER_INSET + it.h / 2 : vh - MARKER_INSET - it.h / 2;
        const boxAt = (t: number): Rect => (upright
            ? { x0: fixed - it.w / 2, x1: fixed + it.w / 2, y0: t - it.h / 2, y1: t + it.h / 2 }
            : { x0: t - it.w / 2, x1: t + it.w / 2, y0: fixed - it.h / 2, y1: fixed + it.h / 2 });
        const free = (t: number) => {
            const r = widen(boxAt(t), MARKER_GAP);
            return !obstacles.some(o => rectsOverlap(r, o)) && !taken.some(o => rectsOverlap(r, o));
        };
        // The nearest free place along the edge, either way: two planets side by side keep their order on the screen.
        for (let d = 0; d <= MARKER_SLIDE; d += STEP) {
            const spot = [ideal + d, ideal - d].find(t => t >= lo && t <= hi && free(t));
            if (spot === undefined) continue;
            const box = boxAt(spot);
            taken.push(box);
            out.push(upright ? { id: it.id, cx: fixed, cy: spot } : { id: it.id, cx: spot, cy: fixed });
            break;
        }
    }
    return out;
}
