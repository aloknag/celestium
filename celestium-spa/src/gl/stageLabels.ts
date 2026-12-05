// The Instrument's own words on the stage: VE SS AE WS inside the ring, and the calendar's gap by the true Sun.
import { LABEL } from './labels';

// kind: the season marks, the calendar's gap by the Sun, and in the Null Interval the ring's NULL and its countdown.
export interface StageLabel { text: string; x: number; y: number; kind: 'mark' | 'gap' | 'null' | 'countdown' }

const LOOK: Record<StageLabel['kind'], string> = {
    mark: 'font-size:10px;color:rgba(190,200,228,0.85)',
    gap: 'font-size:11px;color:rgba(255,206,138,0.97)',
    null: 'font-size:16px;letter-spacing:0.3em;color:#f0958a',
    countdown: 'font-size:11px;color:#f0958a',
};

export class StageLabels {
    private readonly wrap: HTMLDivElement;       // carries .gl-root: the scope of the lazy stylesheet
    private readonly root: HTMLDivElement;
    private readonly els: Array<{ el: HTMLSpanElement; key: string; at: string; o: number; w: number; h: number; x: number; y: number }> = [];

    constructor(host: HTMLElement) {
        this.wrap = document.createElement('div');
        this.wrap.className = 'gl-root';
        this.root = document.createElement('div');
        this.root.className = 'pointer-events-none absolute inset-0 z-[5] overflow-hidden';
        this.root.setAttribute('aria-hidden', 'true');
        this.root.dataset.gl = 'stage';
        this.wrap.appendChild(this.root);
        host.appendChild(this.wrap);
    }

    update(items: StageLabel[], opacity: number): void {
        while (this.els.length < items.length) {
            const el = document.createElement('span');
            el.className = LABEL;
            this.root.appendChild(el);
            this.els.push({ el, key: '', at: '', o: -1, w: 0, h: 0, x: 0, y: 0 });
        }
        this.els.forEach((e, i) => {
            const item = items[i];
            const o = item ? Math.round(opacity * 100) / 100 : 0;
            if (item) {
                const key = `${item.kind}|${item.text}`;
                if (key !== e.key) {
                    e.key = key;
                    e.el.textContent = item.text;
                    e.el.style.cssText = `${LOOK[item.kind]};opacity:${Math.max(0, e.o)};transform:${e.at}`;
                    e.w = e.el.offsetWidth; e.h = e.el.offsetHeight;      // measured once per word
                }
                e.x = item.x; e.y = item.y;
                const at = `translate3d(${item.x.toFixed(1)}px,${item.y.toFixed(1)}px,0) translate(-50%,-50%)`;
                if (at !== e.at) { e.at = at; e.el.style.transform = at; }
            }
            if (o !== e.o) { e.o = o; e.el.style.opacity = String(o); }
        });
    }

    hide(): void { this.update([], 0); }

    // Where the words are, CSS px (read by the checks).
    boxes(): Array<{ n: string; x: number; y: number; w: number; h: number; v: number }> {
        return this.els.filter(e => e.o > 0).map(e => ({ n: e.el.textContent ?? '', x: e.x, y: e.y, w: e.w, h: e.h, v: 1 }));
    }

    dispose(): void { this.wrap.remove(); }
}
