// The 13 constellation names, the Moon's own label (a phase glyph and its name), the five planets' names and two readability scrims, as plain DOM. Labels are positioned from the
// same view-projection as the scene (so they follow it, including a mirrored projection) but their text
// is never mirrored. Each name sits a fixed gap outside the ring along the ring's own outward normal on
// screen (a planet's name sits just inside it, off its disc), is dimmed on the far arc, and is hidden (never drawn over text) when it would collide with the
// overlay or another name. The scrims sit under the existing overlay so the clock stays readable over the
// Sun's bloom and the lit limb.
import { outwardCentre, visibleLabels } from '../lib/skyLabels';
import { glyphPath } from '../lib/skyMoonGlyph';
import type { MoonGlyph } from '../lib/skyMoonGlyph';
import type { LabelBox, Placed } from '../lib/skyLabels';
import { markerText, placeMarkers } from '../lib/skyEdgeMarkers';
import type { Edge, MarkerIn } from '../lib/skyEdgeMarkers';
import { project } from '../lib/mat4';
import type { Mat4 } from '../lib/mat4';
import { rectsOverlap } from '../lib/skyOverlayModel';
import type { Rect } from '../lib/skyOverlayModel';
import type { SectorLabel } from '../lib/skyRing';

const LABEL = 'absolute left-0 top-0 whitespace-nowrap font-sky-mono leading-none will-change-transform [text-shadow:0_0_7px_rgba(3,5,12,0.95)]';
const DIM = 'rgba(165,174,200,0.62)';
const SUN = 'rgba(255,206,138,0.97)';
const GAP_PX = 14;               // the box edge keeps this far from the ring
const SUN_EXTRA_PX = 8;          // the Sun's own name steps further out, off its glow
const FADE_S = 0.16;
const MOVE_PX = 0.25;            // a name is moved on the page once it is this far from where it was drawn: each move costs the browser a style pass and a new layer tree, and a quarter pixel is not seen
const MOON_GAP_PX = 6;           // the Moon's label sits this far off the Moon's limb
const MOON_COLOR = 'rgba(232,236,245,0.86)';
const PLANET_GAP_PX = 7;         // a planet's name keeps this far off the planet's disc (and its halo), on the inside of the ring
const HIGHLIT = 'rgba(255,206,138,0.97)';
const GHOST = 0.02;              // a name this faint is not there: it neither hides another nor is hidden
const NOWHERE: LabelBox = { cx: -1e6, cy: -1e6, w: 0, h: 0 };   // a name that is not to be shown takes no room from the others
const POINT = 'rgba(232,236,245,0.9)';
// My Sky's line of words: above the frame chips, wherever they are (lib/skyOverlayModel.ts mySkyNoteRect mirrors it).
const NOTE = 'pointer-events-none absolute bottom-[142px] left-1/2 z-[5] w-[min(92vw,340px)] -translate-x-1/2 text-center whitespace-pre-line font-sky-mono text-[11px] leading-[15px] tracking-[0.08em] text-night-dim [text-shadow:0_0_8px_rgba(3,5,12,0.95)] md:bottom-[68px] md:left-7 md:translate-x-0 md:text-left [@media(max-height:479.98px)]:bottom-[48px]';
const SUN_KEEP_OUT = 0.6;        // of the Sun's glow radius: a marker keeps off the Sun's glow
const rectOf = (b: LabelBox, pad = 0): Rect => ({ x0: b.cx - b.w / 2 - pad, y0: b.cy - b.h / 2 - pad, x1: b.cx + b.w / 2 + pad, y1: b.cy + b.h / 2 + pad });
// the same rectangles to within half a pixel
const sameRects = (a: Rect[], b: Rect[]): boolean => a.length === b.length && a.every((r, i) =>
    Math.abs(r.x0 - b[i].x0) <= 0.5 && Math.abs(r.y0 - b[i].y0) <= 0.5 && Math.abs(r.x1 - b[i].x1) <= 0.5 && Math.abs(r.y1 - b[i].y1) <= 0.5);

// One planet for its name: where its disc is on the screen (CSS px) and which way the inside of the ring lies from it.
export interface PlanetLabelView {
    name: string;
    color: string;
    x: number; y: number; r: number;
    dx: number; dy: number;      // unit vector from the disc toward the inside of the ring, on screen
    far: number;                 // 0 on the near side of the ring .. 1 on the far side
    priority: number;            // lower wins a collision (planetLabelPriority)
    forced: boolean;             // highlighted from the Menu: shown over a crowd and the Sun's glow
    edge: Edge | null;           // beyond this screen edge (the ring is faded away there): the name stands at the edge as a marker and points the way
    blocked: boolean;            // cannot be shown at all: behind the Earth, or the ring is faded away there by text
    inGlare: boolean;            // inside the Sun's glow: hidden unless forced
}

export interface LabelView {
    vp: Mat4;
    cssW: number;
    cssH: number;
    sunName: string;
    dist: number;                // camera distance, Earth radii
    ringRadius: number;
    opacity: number;
    rects: Rect[];               // overlay text and controls (see skyOverlayModel)
    dtMs: number;
    progress?: (i: number, n: number) => number;   // ignition: each name appears in turn
    moon?: {                     // the Moon on screen (CSS px), for its label
        x: number; y: number; r: number;
        earth: { x: number; y: number; r: number };
        hidden: boolean;         // the Earth is in front of it
        glyph: MoonGlyph;        // its phase as the Earth sees it
    };
    planets?: PlanetLabelView[];
    sun?: { x: number; y: number; glow: number };   // the Sun's glow on screen (CSS px): markers keep off it
    // My Sky: the constellation names stand where the caller says (a point on the ecliptic and the way to step off it),
    // and the compass points stand on the horizon.
    anchors?: Array<{ x: number; y: number; dx: number; dy: number; hidden: boolean }>;
    compass?: Array<{ text: string; x: number; y: number; strong: boolean; hidden: boolean }>;
}

export interface LabelInfo { name: string; cx: number; cy: number; w: number; h: number; visible: boolean; o?: number }   // o: the opacity drawn (planets' names only)

export class Labels {
    private readonly wrap: HTMLDivElement;       // carries .gl-root: the scope of the GPU landing's stylesheet
    private readonly root: HTMLDivElement;
    private readonly els: HTMLSpanElement[] = [];
    private sunName = '';
    private compact: boolean | null = null;
    private readonly last: Array<[number, number, number]> = [];
    private readonly shown: number[] = [];                         // fade state per label, 0..1
    private readonly size: Array<[number, number]> = [];
    private readonly labels: SectorLabel[];
    private info: LabelInfo[] = [];
    private readonly title: HTMLDivElement;
    private titleShown = '';                                        // the opacity last written: the card is off for nearly the whole session
    private readonly moonEl: HTMLSpanElement;
    private readonly moonPath: SVGPathElement;
    private moonKey = '';
    private moonShown = 0;
    private moonSize: [number, number] = [50, 11];
    private readonly moonLast: [number, number, number] = [Infinity, Infinity, Infinity];
    private readonly pEls: HTMLSpanElement[] = [];                   // the planets' names, made when the first frame names them
    private readonly pShown: number[] = [];
    private readonly pSize: Array<[number, number]> = [];
    private readonly pLast: Array<[number, number, number]> = [];
    private readonly pColor: string[] = [];
    private readonly pText: string[] = [];
    private readonly pBox: Array<LabelBox | null> = [];               // where each name was last placed: a name that fades out is still there
    private pPlaced: { views: PlanetLabelView[]; rects: Rect[]; keepOff: Rect[]; base: number; items: Placed[]; placed: Array<{ box: LabelBox; at: number } | null> } | null = null;   // the last placement, reused while nothing it depends on moved
    private pSettled: { placed: object; strong: Rect[]; info: LabelInfo[] } | null = null;   // the last update, when every fade had arrived: nothing to do while it holds
    private readonly cEls: HTMLSpanElement[] = [];                   // the compass points, made the first time My Sky names them
    private readonly cShown: number[] = [];
    private readonly cSize: Array<[number, number]> = [];
    private readonly cLast: Array<[number, number, number]> = [];
    private note: HTMLDivElement | null = null;
    private noteShown = '';

    // labels are positioned on the unit ring (sectorLabels(1, 0)); update() scales them to the real one.
    constructor(host: HTMLElement, labels: SectorLabel[]) {
        this.labels = labels;
        this.wrap = document.createElement('div');
        this.wrap.className = 'gl-root';
        this.root = document.createElement('div');
        this.wrap.appendChild(this.root);
        this.root.setAttribute('aria-hidden', 'true');
        this.root.className = 'pointer-events-none absolute inset-0 z-[5] overflow-hidden';
        this.root.dataset.gl = 'labels';
        // Scrims: the readout (top-left on desktop, centred on phones) and the sentence and controls (bottom).
        for (const cls of [
            'absolute inset-x-0 top-0 h-[210px] bg-gradient-to-b from-[rgba(4,6,14,0.62)] to-transparent md:right-auto md:h-[320px] md:w-[520px] md:bg-[radial-gradient(ellipse_at_top_left,rgba(4,6,14,0.72),transparent_68%)]',
            'absolute inset-x-0 bottom-0 h-[200px] bg-gradient-to-t from-[rgba(4,6,14,0.72)] to-transparent',
        ]) {
            const s = document.createElement('div');
            s.className = cls;
            this.root.appendChild(s);
        }
        this.title = document.createElement('div');
        // One line from 640 px; on a phone one sentence to a line, so the break is where the sense is and the two lines
        // are centred and of a like length (text-wrap: balance keeps any longer face or larger system font honest too).
        this.title.className = 'absolute inset-x-0 top-[44%] -translate-y-1/2 px-6 text-center font-sky-serif text-[clamp(18px,3.4vw,32px)] italic leading-snug tracking-wide text-night-text opacity-0 [text-shadow:0_2px_24px_rgba(0,0,0,0.85)] [text-wrap:balance]';
        this.title.innerHTML = '<span class="max-sm:block">We do not watch the clock.</span> <span class="max-sm:block">We watch the sky.</span>';
        this.root.appendChild(this.title);
        for (const l of labels) {
            const el = document.createElement('span');
            el.className = LABEL;
            el.textContent = l.name;
            this.root.appendChild(el);
            this.els.push(el);
            this.last.push([Infinity, Infinity, Infinity]);   // forces the first write
            this.shown.push(0);
            this.size.push([l.name.length * 6.6, 11]);
        }
        // The Moon's label: a small disc showing its phase as seen from the Earth, then its name.
        this.moonEl = document.createElement('span');
        this.moonEl.className = `${LABEL} inline-flex items-center gap-1`;
        this.moonEl.style.cssText = `color:${MOON_COLOR};font-size:9.5px;opacity:0`;
        this.moonEl.innerHTML = '<svg width="11" height="11" viewBox="-1.1 -1.1 2.2 2.2" aria-hidden="true"><circle r="1" fill="rgba(165,174,200,0.26)"/><path fill="rgba(238,241,250,0.96)"/></svg><span>MOON</span>';
        this.moonPath = this.moonEl.querySelector('path') as SVGPathElement;
        this.root.appendChild(this.moonEl);
        host.appendChild(this.wrap);
    }

    // The ignition title card: p runs 0..1..0 (rise, hold, fall).
    setTitle(p: number): void {
        const v = Math.min(1, Math.max(0, p));
        const opacity = v.toFixed(3);
        if (opacity === this.titleShown) return;
        this.titleShown = opacity;
        this.title.style.opacity = opacity;
        this.title.style.transform = `translateY(calc(-50% + ${((1 - v) * 10).toFixed(1)}px))`;
    }

    // My Sky's line of words (null: none), outside the aria-hidden names so it is read out.
    setNote(text: string | null, opacity = 1): void {
        const key = text === null ? '' : `${opacity.toFixed(2)}|${text}`;
        if (key === this.noteShown) return;
        this.noteShown = key;
        if (!this.note) {
            this.note = document.createElement('div');
            this.note.className = NOTE;
            this.note.dataset.sky = 'mysky-note';
            this.wrap.appendChild(this.note);
        }
        this.note.textContent = text ?? '';
        this.note.style.display = text === null ? 'none' : '';
        this.note.style.opacity = opacity.toFixed(2);
    }

    // Where every name is and whether it is drawn, in CSS px (read by the overlap check).
    boxes(): LabelInfo[] { return this.info; }

    update(v: LabelView): void {
        const compact = v.cssW < 560;
        const restyle = v.sunName !== this.sunName || compact !== this.compact;
        this.sunName = v.sunName;
        this.compact = compact;
        if (restyle) {
            this.labels.forEach((l, i) => {
                const el = this.els[i];
                const isSun = l.name === v.sunName;
                el.textContent = compact ? l.abbr : l.name;
                el.style.color = isSun ? SUN : DIM;
                el.style.fontSize = isSun ? '11px' : '9.5px';
                el.style.fontWeight = isSun ? '700' : '400';
                const w = el.offsetWidth, h = el.offsetHeight;
                this.size[i] = [w > 0 ? w : (el.textContent ?? '').length * 6.6, h > 0 ? h : 11];
            });
            const mw = this.moonEl.offsetWidth, mh = this.moonEl.offsetHeight;
            if (mw > 0) this.moonSize = [mw, mh > 0 ? mh : 11];
            this.pEls.forEach((_, i) => this.measurePlanet(i));
            this.pPlaced = null;                       // widths may have changed
        }
        const R = v.ringRadius;
        const placed = this.labels.map((l, i) => {
            const isSun = l.name === v.sunName;
            const own = v.anchors?.[i];
            if (own) {
                const [w, h] = this.size[i];
                const c = outwardCentre(own, { x: own.dx, y: own.dy }, w, h, GAP_PX + (isSun ? SUN_EXTRA_PX : 0));
                return { box: { cx: c.x, cy: c.y, w, h }, far: 0, priority: isSun ? 0 : 1, hidden: own.hidden };
            }
            const a = project(v.vp, [l.pos[0] * R, l.pos[1] * R, 0], v.cssW, v.cssH);
            const b = project(v.vp, [l.pos[0] * R * 1.05, l.pos[1] * R * 1.05, 0], v.cssW, v.cssH);
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const d = len > 1e-6 ? { x: (b.x - a.x) / len, y: (b.y - a.y) / len } : { x: 0, y: -1 };
            const [w, h] = this.size[i];
            const c = outwardCentre(a, d, w, h, GAP_PX + (isSun ? SUN_EXTRA_PX : 0));
            const far = Math.min(1, Math.max(0, (a.w - (v.dist - R)) / (2 * R)));
            const box: LabelBox = { cx: c.x, cy: c.y, w, h };
            return { box, far, priority: isSun ? 0 : 1 + far, hidden: false };
        });
        // The Moon's label goes out from the Moon along the line from the Earth, like the names go out from the ring.
        let moonBox: LabelBox | null = null;
        if (v.moon) {
            const m = v.moon, dx = m.x - m.earth.x, dy = m.y - m.earth.y, len = Math.hypot(dx, dy);
            const d = len > 1e-3 ? { x: dx / len, y: dy / len } : { x: 0, y: -1 };
            const [mw, mh] = this.moonSize;
            const c = outwardCentre({ x: m.x + d.x * m.r, y: m.y + d.y * m.r }, d, mw, mh, MOON_GAP_PX);
            moonBox = { cx: c.x, cy: c.y, w: mw, h: mh };
        }
        const items: Placed[] = placed.map(p => (p.hidden ? { box: NOWHERE, priority: p.priority } : p));
        if (moonBox) items.push({ box: moonBox, priority: 0.5 });
        const compassAt = items.length;
        const points = this.placeCompass(v);
        for (const p of points) items.push({ box: p.box, priority: p.priority });
        // What a planet's marker at the screen edge keeps clear of, besides the overlay text: the Moon's name, the Sun's sector name, the Sun's glow.
        const sunIdx = this.labels.findIndex(l => l.name === v.sunName);
        const keepOff: Rect[] = [];
        if (moonBox) keepOff.push(rectOf(moonBox));
        if (sunIdx >= 0 && !placed[sunIdx].hidden) keepOff.push(rectOf(placed[sunIdx].box));
        if (v.sun) { const g = SUN_KEEP_OUT * v.sun.glow; keepOff.push({ x0: v.sun.x - g, y0: v.sun.y - g, x1: v.sun.x + g, y1: v.sun.y + g }); }
        const planetBoxes = this.placePlanets(v, items, keepOff);
        const vis = visibleLabels(items, v.rects, v.cssW, v.cssH);
        let moonVis = moonBox !== null && vis[placed.length] === true;
        if (moonVis && moonBox && v.moon) {                      // never over the Earth's disc, and not for a Moon the Earth hides
            const e = v.moon.earth;
            const nx = Math.max(moonBox.cx - moonBox.w / 2, Math.min(e.x, moonBox.cx + moonBox.w / 2)), ny = Math.max(moonBox.cy - moonBox.h / 2, Math.min(e.y, moonBox.cy + moonBox.h / 2));
            if (Math.hypot(nx - e.x, ny - e.y) < e.r + 3 || v.moon.hidden) moonVis = false;
        }
        const k = 1 - Math.exp(-Math.min(v.dtMs, 100) / 1000 / FADE_S);
        this.info = [];
        this.labels.forEach((l, i) => {
            const el = this.els[i];
            const p = placed[i];
            this.shown[i] += ((vis[i] ? 1 : 0) - this.shown[i]) * k;
            if (Math.abs(this.shown[i] - (vis[i] ? 1 : 0)) < 0.004) this.shown[i] = vis[i] ? 1 : 0;
            const o = (1 - 0.5 * p.far) * v.opacity * this.shown[i] * (v.progress ? v.progress(i, this.labels.length) : 1);
            const prev = this.last[i];
            if (!p.hidden && (Math.abs(prev[0] - p.box.cx) > MOVE_PX || Math.abs(prev[1] - p.box.cy) > MOVE_PX)) {
                el.style.transform = `translate3d(${p.box.cx.toFixed(1)}px,${p.box.cy.toFixed(1)}px,0) translate(-50%,-50%)`;
                prev[0] = p.box.cx; prev[1] = p.box.cy;
            }
            if (Math.abs(prev[2] - o) > 0.01) {
                el.style.opacity = o.toFixed(2);
                prev[2] = o;
            }
            this.info.push({ name: l.name, cx: p.box.cx, cy: p.box.cy, w: p.box.w, h: p.box.h, visible: vis[i] });
        });
        if (moonBox && v.moon) this.updateMoon(v, moonBox, moonVis, k);
        else if (this.moonShown > 0) { this.moonShown = 0; this.moonLast[2] = 0; this.moonEl.style.opacity = '0'; }   // no Moon in this picture
        this.updateCompass(v, points, vis, compassAt, k);
        // The names a planet's must never be drawn over, as drawn this frame: the Moon's and the Sun's sector's.
        const stronger: Array<{ rect: Rect; o: number }> = [];
        if (moonBox) stronger.push({ rect: rectOf(moonBox, 2), o: v.opacity * this.moonShown });
        if (sunIdx >= 0) stronger.push({ rect: rectOf(placed[sunIdx].box, 2), o: (1 - 0.5 * placed[sunIdx].far) * v.opacity * this.shown[sunIdx] });
        this.updatePlanets(v, planetBoxes, vis, k, stronger);
    }

    private placeCompass(v: LabelView): Array<{ box: LabelBox; priority: number; hidden: boolean }> {
        return (v.compass ?? []).map((c, i) => {
            if (!this.cEls[i]) {
                const el = document.createElement('span');
                el.className = LABEL;
                el.style.cssText = `opacity:0;color:${c.strong ? POINT : DIM};font-size:${c.strong ? 12 : 9}px;font-weight:${c.strong ? 600 : 400}`;
                el.textContent = c.text;
                this.root.appendChild(el);
                this.cEls.push(el);
                this.cShown.push(0);
                this.cLast.push([Infinity, Infinity, Infinity]);
                this.cSize.push([el.offsetWidth || c.text.length * 8, el.offsetHeight || 12]);
            }
            const [w, h] = this.cSize[i];
            return { box: c.hidden ? NOWHERE : { cx: c.x, cy: c.y, w, h }, priority: c.strong ? 0.3 : 3, hidden: c.hidden };
        });
    }

    private updateCompass(v: LabelView, points: Array<{ box: LabelBox; hidden: boolean }>, vis: boolean[], at: number, k: number): void {
        this.cEls.forEach((el, i) => {
            const p = points[i], visible = p !== undefined && !p.hidden && vis[at + i] === true;
            this.cShown[i] += ((visible ? 1 : 0) - this.cShown[i]) * k;
            if (Math.abs(this.cShown[i] - (visible ? 1 : 0)) < 0.004) this.cShown[i] = visible ? 1 : 0;
            const o = p ? v.opacity * this.cShown[i] : 0;
            const last = this.cLast[i];
            if (p && !p.hidden && (Math.abs(last[0] - p.box.cx) > MOVE_PX || Math.abs(last[1] - p.box.cy) > MOVE_PX)) {
                el.style.transform = `translate3d(${p.box.cx.toFixed(1)}px,${p.box.cy.toFixed(1)}px,0) translate(-50%,-50%)`;
                last[0] = p.box.cx; last[1] = p.box.cy;
            }
            if (Math.abs(last[2] - o) > 0.01) { el.style.opacity = o.toFixed(2); last[2] = o; }
            if (p) this.info.push({ name: el.textContent ?? '', cx: p.box.cx, cy: p.box.cy, w: this.cSize[i][0], h: this.cSize[i][1], visible });
        });
    }

    private measurePlanet(i: number): void {
        const el = this.pEls[i];
        const w = el.offsetWidth, h = el.offsetHeight;
        this.pSize[i] = [w > 0 ? w : (el.textContent ?? '').length * 6.6, h > 0 ? h : 11];
    }

    // The planets' names. One that is on the screen stands just inside the ring, off its disc; one beyond a screen edge (a phone crops the
    // ring at the sides) stands at that edge as a marker, level with it, with an arrow, kept off the overlay text, off the Moon's name,
    // the Sun's sector name and the Sun's glow, and off the other markers. Each that can be shown joins the shared list for the
    // collision pass, where the brighter planet wins (the chosen one always); one that cannot be shown (behind the Earth, faded by text,
    // in the Sun's glow unless chosen, over the Earth's disc) takes no room in it.
    private placePlanets(v: LabelView, items: Placed[], keepOff: Rect[]): Array<{ box: LabelBox; at: number } | null> {
        const ps = v.planets ?? [];
        while (this.pEls.length < ps.length) {
            const i = this.pEls.length;
            const el = document.createElement('span');
            el.className = LABEL;
            el.style.cssText = 'font-size:9.5px;opacity:0';
            el.textContent = ps[i].name;
            this.root.appendChild(el);
            this.pEls.push(el);
            this.pShown.push(0);
            this.pLast.push([Infinity, Infinity, Infinity]);
            this.pColor.push('');
            this.pText.push(ps[i].name);
            this.pSize.push([ps[i].name.length * 6.6, 11]);
            this.pBox.push(null);
            this.measurePlanet(i);
        }
        const last = this.pPlaced;                     // the same planets (the same screen data) and nothing the markers keep off has moved
        if (last && last.views === ps && last.rects === v.rects && last.base === items.length && sameRects(last.keepOff, keepOff)) {
            for (const it of last.items) items.push(it);
            return last.placed;
        }
        const base = items.length;
        const earth = v.moon?.earth;
        const placed: Array<{ box: LabelBox; at: number } | null> = ps.map(() => null);
        const markers: MarkerIn[] = [];
        ps.forEach((p, i) => {
            const text = p.edge ? markerText(p.edge, p.name) : p.name;
            if (text !== this.pText[i]) { this.pEls[i].textContent = text; this.pText[i] = text; this.measurePlanet(i); }
            const [w, h] = this.pSize[i];
            if (p.edge) {
                if (!p.blocked) markers.push({ id: i, edge: p.edge, x: p.x, y: p.y, w, h, priority: p.priority });
                return;
            }
            if (p.blocked || (p.inGlare && !p.forced)) return;
            const c = outwardCentre({ x: p.x, y: p.y }, { x: p.dx, y: p.dy }, w, h, p.r + PLANET_GAP_PX);
            if (earth) {
                const nx = Math.max(c.x - w / 2, Math.min(earth.x, c.x + w / 2)), ny = Math.max(c.y - h / 2, Math.min(earth.y, c.y + h / 2));
                if (Math.hypot(nx - earth.x, ny - earth.y) < earth.r + 3) return;
            }
            const box: LabelBox = { cx: c.x, cy: c.y, w, h };
            items.push({ box, priority: p.priority });
            placed[i] = { box, at: items.length - 1 };
        });
        const names = placed.flatMap(p => (p ? [rectOf(p.box)] : []));                    // the names of planets on the screen are fixed to their discs: a marker moves, they do not
        for (const s of placeMarkers(markers, [...v.rects, ...keepOff, ...names], v.cssW, v.cssH)) {       // already clear of each other and of the text, so no extra clearance is asked of them
            const [w, h] = this.pSize[s.id];
            const box: LabelBox = { cx: s.cx, cy: s.cy, w, h };
            items.push({ box, priority: ps[s.id].priority });
            placed[s.id] = { box, at: items.length - 1 };
        }
        this.pPlaced = { views: ps, rects: v.rects, keepOff, base, items: items.slice(base), placed };
        return placed;
    }

    // The fade and the writes for the planets' names. No ghosts: a name that overlaps a stronger one that is drawn (the Moon's, the Sun's
    // sector's, a brighter planet's, the one chosen) is not drawn at all from this frame on, whatever its fade was doing, so one name
    // never shows through another while it fades out.
    private updatePlanets(v: LabelView, placed: Array<{ box: LabelBox; at: number } | null>, vis: boolean[], k: number, stronger: Array<{ rect: Rect; o: number }>): void {
        const ps = v.planets ?? [];
        const strong = stronger.filter(s => s.o > GHOST).map(s => s.rect);
        const done = this.pSettled;                  // same placement, same stronger names, every fade arrived: nothing would be written
        if (done && !v.progress && done.placed === placed && sameRects(done.strong, strong) && placed.every((pl, i) => (pl !== null && vis[pl.at] === true ? 1 : 0) === this.pShown[i])) {
            for (const i of done.info) this.info.push(i);
            return;
        }
        const o = ps.map((p, i) => {
            const pl = placed[i];
            if (pl) this.pBox[i] = pl.box;
            const visible = pl !== null && vis[pl.at] === true;
            this.pShown[i] += ((visible ? 1 : 0) - this.pShown[i]) * k;
            if (Math.abs(this.pShown[i] - (visible ? 1 : 0)) < 0.004) this.pShown[i] = visible ? 1 : 0;
            return (p.edge ? 1 : 1 - 0.5 * p.far) * v.opacity * this.pShown[i] * (v.progress ? v.progress(this.labels.length - 1, this.labels.length) : 1);
        });
        const drawn = [...strong];
        const order = ps.map((_, i) => i).sort((a, b) => ps[a].priority - ps[b].priority || a - b);
        for (const i of order) {
            const box = this.pBox[i];
            if (!box || o[i] <= GHOST) continue;
            const r = rectOf(box, 2);
            if (drawn.some(d => rectsOverlap(r, d))) { o[i] = 0; this.pShown[i] = 0; } else drawn.push(r);
        }
        ps.forEach((p, i) => {
            const el = this.pEls[i], pl = placed[i];
            const last = this.pLast[i];
            const color = p.forced ? HIGHLIT : p.edge ? DIM : p.color;
            if (color !== this.pColor[i]) { el.style.color = color; this.pColor[i] = color; }
            if (pl && o[i] > 0 && (Math.abs(last[0] - pl.box.cx) > MOVE_PX || Math.abs(last[1] - pl.box.cy) > MOVE_PX)) {   // no writes for a name nobody can see
                el.style.transform = `translate3d(${pl.box.cx.toFixed(1)}px,${pl.box.cy.toFixed(1)}px,0) translate(-50%,-50%)`;
                last[0] = pl.box.cx; last[1] = pl.box.cy;
            }
            if (Math.abs(last[2] - o[i]) > 0.01) { el.style.opacity = o[i].toFixed(2); last[2] = o[i]; }
            const [w, h] = this.pSize[i];
            this.info.push({ name: p.name, cx: pl ? pl.box.cx : p.x, cy: pl ? pl.box.cy : p.y, w, h, visible: pl !== null && vis[pl.at] === true, o: o[i] });
        });
        this.pSettled = { placed, strong, info: this.info.slice(this.info.length - ps.length) };
    }

    // The Moon label: glyph (only redrawn when the phase moves), place, fade.
    private updateMoon(v: LabelView, box: LabelBox, visible: boolean, k: number): void {
        const g = v.moon!.glyph;
        const key = `${Math.round(g.lit * 400)}|${g.litRight}`;
        if (key !== this.moonKey) {
            this.moonKey = key;
            this.moonPath.setAttribute('d', glyphPath(g));
            this.moonPath.setAttribute('transform', g.litRight ? '' : 'scale(-1 1)');
        }
        this.moonShown += ((visible ? 1 : 0) - this.moonShown) * k;
        if (Math.abs(this.moonShown - (visible ? 1 : 0)) < 0.004) this.moonShown = visible ? 1 : 0;
        const o = v.opacity * this.moonShown * (v.progress ? v.progress(this.labels.length - 1, this.labels.length) : 1);
        const last = this.moonLast;
        if (Math.abs(last[0] - box.cx) > MOVE_PX || Math.abs(last[1] - box.cy) > MOVE_PX) {
            this.moonEl.style.transform = `translate3d(${box.cx.toFixed(1)}px,${box.cy.toFixed(1)}px,0) translate(-50%,-50%)`;
            last[0] = box.cx; last[1] = box.cy;
        }
        if (Math.abs(last[2] - o) > 0.01) { this.moonEl.style.opacity = o.toFixed(2); last[2] = o; }
        this.info.push({ name: 'MOON', cx: box.cx, cy: box.cy, w: box.w, h: box.h, visible });
    }

    dispose(): void {
        this.wrap.remove();
    }
}
