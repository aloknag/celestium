import { describe, it, expect } from 'vitest';
import { MARKER_GAP, MARKER_INSET, MARKER_INWARD, MARKER_SLIDE, edgeBeyond, markerText, placeMarkers } from './skyEdgeMarkers';
import type { MarkerIn } from './skyEdgeMarkers';
import { rectsOverlap } from './skyOverlayModel';
import type { Rect } from './skyOverlayModel';

const VW = 390, VH = 844, W = 50, H = 10;
const m = (id: number, edge: MarkerIn['edge'], x: number, y: number, priority = 0.7): MarkerIn => ({ id, edge, x, y, w: W, h: H, priority });
const box = (cx: number, cy: number): Rect => ({ x0: cx - W / 2, y0: cy - H / 2, x1: cx + W / 2, y1: cy + H / 2 });
const widen = (r: Rect, g: number): Rect => ({ x0: r.x0 - g, y0: r.y0 - g, x1: r.x1 + g, y1: r.y1 + g });
const at = (out: ReturnType<typeof placeMarkers>, id: number) => out.find(o => o.id === id);

describe('edgeBeyond', () => {
    it('names the side a point is past, the left or right one first when it is past a corner', () => {
        expect(edgeBeyond(-30, 400, VW, VH, 12)).toBe('left');
        expect(edgeBeyond(450, 400, VW, VH, 12)).toBe('right');
        expect(edgeBeyond(200, -5, VW, VH, 12)).toBe('top');
        expect(edgeBeyond(200, 900, VW, VH, 12)).toBe('bottom');
        expect(edgeBeyond(-30, -30, VW, VH, 12)).toBe('left');
        expect(edgeBeyond(420, 900, VW, VH, 12)).toBe('right');
    });
    it('counts the margin as beyond, and anything clear of it as on the screen', () => {
        expect(edgeBeyond(11, 400, VW, VH, 12)).toBe('left');
        expect(edgeBeyond(12, 400, VW, VH, 12)).toBeNull();
        expect(edgeBeyond(200, 400, VW, VH, 12)).toBeNull();
    });
});

describe('markerText', () => {
    it('puts a small arrow on the side the planet lies: before the name at the left and the top, after it at the right, below it at the bottom', () => {
        expect(markerText('left', 'MARS')).toBe('◂ MARS');
        expect(markerText('right', 'MARS')).toBe('MARS ▸');
        expect(markerText('top', 'MARS')).toBe('▴ MARS');
        expect(markerText('bottom', 'MARS')).toBe('▾ MARS');
    });
});

describe('placeMarkers', () => {
    it('stands a marker at the edge on the planet\'s side, level with the planet', () => {
        const out = placeMarkers([m(1, 'left', -40, 500), m(2, 'right', 470, 300), m(3, 'top', 120, -20), m(4, 'bottom', 260, 900)], [], VW, VH);
        expect(at(out, 1)).toEqual({ id: 1, cx: MARKER_INSET + W / 2, cy: 500 });
        expect(at(out, 2)).toEqual({ id: 2, cx: VW - MARKER_INSET - W / 2, cy: 300 });
        expect(at(out, 3)).toEqual({ id: 3, cx: 120, cy: MARKER_INSET + H / 2 });
        expect(at(out, 4)).toEqual({ id: 4, cx: 260, cy: VH - MARKER_INSET - H / 2 });
    });

    it('keeps the whole box inside the inset along the edge too, however far past the corner the planet is', () => {
        const out = placeMarkers([m(1, 'left', -300, -300), m(2, 'right', 700, 1500)], [], VW, VH);
        expect(at(out, 1)).toEqual({ id: 1, cx: MARKER_INSET + W / 2, cy: MARKER_INSET + H / 2 });
        expect(at(out, 2)).toEqual({ id: 2, cx: VW - MARKER_INSET - W / 2, cy: VH - MARKER_INSET - H / 2 });
        expect(placeMarkers([m(3, 'top', -50, -20)], [], VW, VH)[0].cx).toBe(MARKER_INSET + W / 2);
        expect(placeMarkers([m(4, 'bottom', 900, 900)], [], VW, VH)[0].cx).toBe(VW - MARKER_INSET - W / 2);
        const corner = placeMarkers([m(1, 'left', -300, -300), m(3, 'top', -50, -20)], [], VW, VH);      // two planets past the same corner: one is moved off the other, not onto it
        expect(rectsOverlap(box(corner[0].cx, corner[0].cy), box(corner[1].cx, corner[1].cy))).toBe(false);
    });

    it('never stacks two markers: planets at one height on one side stand one above another, the stronger level with its planet, the order kept', () => {
        const out = placeMarkers([m(1, 'left', -10, 400, 0.9), m(2, 'left', -12, 404, 0.6), m(3, 'left', -8, 396, 0.8)], [], VW, VH);
        expect(out).toHaveLength(3);
        const strong = at(out, 2)!, mid = at(out, 3)!, weak = at(out, 1)!;
        expect(strong.cy).toBe(404);                                              // the brightest (lowest number) is level with its planet
        for (const a of out) for (const b of out) if (a.id < b.id) expect(rectsOverlap(widen(box(a.cx, a.cy), MARKER_GAP / 2), widen(box(b.cx, b.cy), MARKER_GAP / 2))).toBe(false);
        expect(mid.cy).toBeLessThan(strong.cy);                                   // the planet that is higher on the screen is still higher
        expect(weak.cy).toBeGreaterThan(strong.cy);                               // ... and the one that is lower on the screen than the brightest stands below it
    });

    it('places five on one side without a touch, all within sliding distance of their planets', () => {
        const items = [1, 2, 3, 4, 5].map(i => m(i, 'right', 420 + i, 300 + i, 0.6 + 0.05 * i));
        const out = placeMarkers(items, [], VW, VH);
        expect(out).toHaveLength(5);
        for (const a of out) {
            const it = items.find(x => x.id === a.id)!;
            expect(Math.abs(a.cy - it.y)).toBeLessThanOrEqual(MARKER_SLIDE);
            for (const b of out) if (a.id < b.id) expect(rectsOverlap(box(a.cx, a.cy), box(b.cx, b.cy))).toBe(false);
        }
    });

    it('slides along the edge past what is in the way, to the nearest free place, and keeps clear of it', () => {
        const text: Rect = { x0: 45, y0: 20, x1: 345, y1: 190 };                  // the phone's readout
        const [out] = placeMarkers([m(1, 'left', -20, 150)], [text], VW, VH);
        expect(out.cx).toBe(MARKER_INSET + W / 2);
        expect(rectsOverlap(widen(box(out.cx, out.cy), MARKER_GAP), text)).toBe(false);
        expect(out.cy).toBeGreaterThan(190);
        expect(out.cy).toBeLessThan(190 + MARKER_GAP + H / 2 + 3);                // the nearest free place, not the next one down
    });

    it('goes the way that is nearer: a marker just above an obstacle slides up, not through it', () => {
        const wall: Rect = { x0: 0, y0: 395, x1: 100, y1: 420 };
        const [out] = placeMarkers([m(1, 'left', -20, 400)], [wall], VW, VH);
        expect(out.cy).toBeLessThan(395);
    });

    it('is left out when there is no free place within sliding distance (it is not put where its planet is not)', () => {
        const wall: Rect = { x0: 0, y0: 400 - MARKER_SLIDE - 40, x1: 100, y1: 400 + MARKER_SLIDE + 40 };
        expect(placeMarkers([m(1, 'left', -20, 400)], [wall], VW, VH)).toEqual([]);
    });

    it('leaves a weaker marker out rather than on top of a stronger one when there is room for only one', () => {
        const above: Rect = { x0: 0, y0: 200, x1: 100, y1: 400 - H / 2 - MARKER_GAP };         // walls leave a gap exactly one marker (and its clearance) tall, level with the planets
        const below: Rect = { x0: 0, y0: 400 + H / 2 + MARKER_GAP, x1: 100, y1: 600 };
        const out = placeMarkers([m(1, 'left', -20, 400, 0.6), m(2, 'left', -20, 400, 0.9)], [above, below], VW, VH);
        expect(out).toEqual([{ id: 1, cx: MARKER_INSET + W / 2, cy: 400 }]);
    });

    it('works along the top and bottom edges the same way', () => {
        const out = placeMarkers([m(1, 'top', 200, -30, 0.6), m(2, 'top', 204, -30, 0.9)], [], VW, VH);
        expect(out).toHaveLength(2);
        expect(at(out, 1)!.cx).toBe(200);
        expect(at(out, 2)!.cx).not.toBe(204);
        expect(rectsOverlap(box(out[0].cx, out[0].cy), box(out[1].cx, out[1].cy))).toBe(false);
        expect(out.every(o => o.cy === MARKER_INSET + H / 2)).toBe(true);
    });

    it('steps inward past a strip of text along the top or bottom edge (the sentence, the controls, the readout), no further than it may', () => {
        const strip: Rect = { x0: 0, y0: VH - 100, x1: VW, y1: VH };               // the bottom of a desktop screen: sentence and rhythm controls from edge to edge
        const [out] = placeMarkers([m(1, 'bottom', 200, VH + 5)], [strip], VW, VH);
        expect(out.cx).toBe(200);
        expect(out.cy).toBe(strip.y0 - MARKER_GAP - H / 2);                        // just clear of it
        const [top] = placeMarkers([m(2, 'top', 200, -5)], [{ x0: 0, y0: 0, x1: VW, y1: 150 }], VW, VH);
        expect(top.cy).toBe(150 + MARKER_GAP + H / 2);
        const tall: Rect = { x0: 0, y0: VH - MARKER_INWARD - MARKER_INSET - 40, x1: VW, y1: VH };
        expect(placeMarkers([m(3, 'bottom', 200, VH + 5)], [tall], VW, VH)).toEqual([]);
        expect(placeMarkers([m(4, 'left', -20, 400)], [{ x0: 0, y0: 0, x1: 150, y1: VH }], VW, VH)).toEqual([]);   // a side marker never steps into the sky
    });

    it('slides along the edge before it steps inward', () => {
        const box1: Rect = { x0: 150, y0: VH - 100, x1: 250, y1: VH };             // only part of the strip is taken: go round it along the edge
        const [out] = placeMarkers([m(1, 'bottom', 200, VH + 5)], [box1], VW, VH);
        expect(out.cy).toBe(VH - MARKER_INSET - H / 2);
        expect(Math.abs(out.cx - 200)).toBeGreaterThan(50);
    });

    it('gives the same answer for the same input, whatever order the planets come in', () => {
        const a = [m(1, 'left', -10, 400, 0.9), m(2, 'left', -12, 404, 0.6), m(3, 'right', 440, 100, 0.7)];
        const sorted = (o: ReturnType<typeof placeMarkers>) => [...o].sort((p, q) => p.id - q.id);
        expect(sorted(placeMarkers(a, [], VW, VH))).toEqual(sorted(placeMarkers([...a].reverse(), [], VW, VH)));
    });
});
