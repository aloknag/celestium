// The 13 constellation names and two readability scrims, as plain DOM. Labels are positioned from the
// same view-projection as the scene (so they follow it, including a mirrored projection) but their text
// is never mirrored. Each name sits a fixed gap outside the ring along the ring's own outward normal on
// screen, is dimmed on the far arc, and is hidden (never drawn over text) when it would collide with the
// overlay or another name. The scrims sit under the existing overlay so the clock stays readable over the
// Sun's bloom and the lit limb.
import { outwardCentre, visibleLabels } from '../lib/skyLabels';
import type { LabelBox } from '../lib/skyLabels';
import { project } from '../lib/mat4';
import type { Mat4 } from '../lib/mat4';
import type { Rect } from '../lib/skyOverlayModel';
import type { SectorLabel } from '../lib/skyRing';

const LABEL = 'absolute left-0 top-0 whitespace-nowrap font-sky-mono leading-none will-change-transform [text-shadow:0_0_7px_rgba(3,5,12,0.95)]';
const DIM = 'rgba(165,174,200,0.62)';
const SUN = 'rgba(255,206,138,0.97)';
const GAP_PX = 14;               // the box edge keeps this far from the ring
const SUN_EXTRA_PX = 8;          // the Sun's own name steps further out, off its glow
const FADE_S = 0.16;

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
}

export interface LabelInfo { name: string; cx: number; cy: number; w: number; h: number; visible: boolean }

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
        this.title.className = 'absolute inset-x-0 top-[44%] -translate-y-1/2 px-6 text-center font-sky-serif text-[clamp(18px,3.4vw,32px)] italic leading-snug tracking-wide text-night-text opacity-0 [text-shadow:0_2px_24px_rgba(0,0,0,0.85)]';
        this.title.textContent = 'We do not watch the clock. We watch the sky.';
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
        host.appendChild(this.wrap);
    }

    // The ignition title card: p runs 0..1..0 (rise, hold, fall).
    setTitle(p: number): void {
        const v = Math.min(1, Math.max(0, p));
        this.title.style.opacity = v.toFixed(3);
        this.title.style.transform = `translateY(calc(-50% + ${((1 - v) * 10).toFixed(1)}px))`;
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
        }
        const R = v.ringRadius;
        const placed = this.labels.map((l, i) => {
            const isSun = l.name === v.sunName;
            const a = project(v.vp, [l.pos[0] * R, l.pos[1] * R, 0], v.cssW, v.cssH);
            const b = project(v.vp, [l.pos[0] * R * 1.05, l.pos[1] * R * 1.05, 0], v.cssW, v.cssH);
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const d = len > 1e-6 ? { x: (b.x - a.x) / len, y: (b.y - a.y) / len } : { x: 0, y: -1 };
            const [w, h] = this.size[i];
            const c = outwardCentre(a, d, w, h, GAP_PX + (isSun ? SUN_EXTRA_PX : 0));
            const far = Math.min(1, Math.max(0, (a.w - (v.dist - R)) / (2 * R)));
            const box: LabelBox = { cx: c.x, cy: c.y, w, h };
            return { box, far, priority: isSun ? 0 : 1 + far };
        });
        const vis = visibleLabels(placed, v.rects, v.cssW, v.cssH);
        const k = 1 - Math.exp(-Math.min(v.dtMs, 100) / 1000 / FADE_S);
        this.info = [];
        this.labels.forEach((l, i) => {
            const el = this.els[i];
            const p = placed[i];
            this.shown[i] += ((vis[i] ? 1 : 0) - this.shown[i]) * k;
            if (Math.abs(this.shown[i] - (vis[i] ? 1 : 0)) < 0.004) this.shown[i] = vis[i] ? 1 : 0;
            const o = (1 - 0.5 * p.far) * v.opacity * this.shown[i] * (v.progress ? v.progress(i, this.labels.length) : 1);
            const prev = this.last[i];
            if (Math.abs(prev[0] - p.box.cx) > 0.05 || Math.abs(prev[1] - p.box.cy) > 0.05) {
                el.style.transform = `translate3d(${p.box.cx.toFixed(1)}px,${p.box.cy.toFixed(1)}px,0) translate(-50%,-50%)`;
                prev[0] = p.box.cx; prev[1] = p.box.cy;
            }
            if (Math.abs(prev[2] - o) > 0.01) {
                el.style.opacity = o.toFixed(2);
                prev[2] = o;
            }
            this.info.push({ name: l.name, cx: p.box.cx, cy: p.box.cy, w: p.box.w, h: p.box.h, visible: vis[i] });
        });
    }

    dispose(): void {
        this.wrap.remove();
    }
}
