// Where each constellation name goes and whether it is drawn. A name is a w×h box whose nearest edge sits
// `gap` px from the ring along the ring's outward normal (so it never touches the line, whatever the tilt),
// and it is hidden when it would leave the screen, sit on the overlay text, or collide with a label that
// matters more (the Sun's sector first, then the ones facing us).
import { rectsOverlap } from './skyOverlayModel';
import type { Rect } from './skyOverlayModel';

export interface LabelBox { cx: number; cy: number; w: number; h: number }
export interface Placed { box: LabelBox; priority: number }       // lower priority number wins a collision

// Centre of a w×h box whose edge is `gap` px from p, outward along the unit vector d.
export function outwardCentre(p: { x: number; y: number }, d: { x: number; y: number }, w: number, h: number, gap: number): { x: number; y: number } {
    const reach = gap + 0.5 * (Math.abs(d.x) * w + Math.abs(d.y) * h);
    return { x: p.x + d.x * reach, y: p.y + d.y * reach };
}

const toRect = (b: LabelBox, pad: number): Rect => ({ x0: b.cx - b.w / 2 - pad, y0: b.cy - b.h / 2 - pad, x1: b.cx + b.w / 2 + pad, y1: b.cy + b.h / 2 + pad });

export const LABEL_EDGE_MARGIN = 12;     // px: a name this close to the screen edge is not drawn

export function visibleLabels(items: Placed[], rects: Rect[], vw: number, vh: number, pad = 2): boolean[] {
    const out = items.map(() => false);
    const order = items.map((_, i) => i).sort((a, b) => items[a].priority - items[b].priority);
    const kept: Rect[] = [];
    for (const i of order) {
        const r = toRect(items[i].box, pad);
        const m = LABEL_EDGE_MARGIN;
        const onScreen = r.x0 >= m && r.y0 >= m && r.x1 <= vw - m && r.y1 <= vh - m;
        if (!onScreen || rects.some(t => rectsOverlap(r, t)) || kept.some(k => rectsOverlap(r, k))) continue;
        out[i] = true;
        kept.push(r);
    }
    return out;
}
