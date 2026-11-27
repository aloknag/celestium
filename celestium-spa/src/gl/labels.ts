// The 13 constellation names and two readability scrims, as plain DOM. Labels are positioned from the
// same view-projection as the scene (so they follow it, including a mirrored projection) but their text
// is never mirrored. The scrims sit under the existing overlay so the clock stays readable over the
// Sun's bloom and the lit limb.
import { project } from '../lib/mat4';
import type { Mat4 } from '../lib/mat4';
import type { SectorLabel } from '../lib/skyRing';

const LABEL = 'absolute left-0 top-0 whitespace-nowrap font-sky-mono leading-none will-change-transform [text-shadow:0_0_7px_rgba(3,5,12,0.95)]';
const DIM = 'rgba(165,174,200,0.62)';
const SUN = 'rgba(255,206,138,0.97)';

export class Labels {
    private readonly root: HTMLDivElement;
    private readonly els: HTMLSpanElement[] = [];
    private sunName = '';
    private compact: boolean | null = null;
    private readonly last: Array<[number, number, number]> = [];
    private readonly labels: SectorLabel[];

    // labels are positioned on a unit ring (see sectorLabels(1, 0.075)); update() scales them to the real one.
    constructor(host: HTMLElement, labels: SectorLabel[]) {
        this.labels = labels;
        this.root = document.createElement('div');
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
        for (const l of labels) {
            const el = document.createElement('span');
            el.className = LABEL;
            el.textContent = l.name;
            this.root.appendChild(el);
            this.els.push(el);
            this.last.push([Infinity, Infinity, Infinity]);   // forces the first write
        }
        host.appendChild(this.root);
    }

    // dist is the camera distance and ringRadius the ring's radius (Earth radii): both set the near/far fade.
    update(vp: Mat4, cssW: number, cssH: number, sunName: string, dist: number, ringRadius: number, opacity: number): void {
        const compact = cssW < 560;
        const restyle = sunName !== this.sunName || compact !== this.compact;
        this.sunName = sunName;
        this.compact = compact;
        this.labels.forEach((l, i) => {
            const el = this.els[i];
            if (restyle) {
                const isSun = l.name === sunName;
                el.textContent = compact ? l.abbr : l.name;
                el.style.color = isSun ? SUN : DIM;
                el.style.fontSize = isSun ? '11px' : '9.5px';
                el.style.fontWeight = isSun ? '700' : '400';
            }
            // the Sun's own label steps out so its glow does not sit on the text
            const out = l.name === sunName ? 1.1 : 1;
            const p = project(vp, [l.pos[0] * ringRadius * out, l.pos[1] * ringRadius * out, 0], cssW, cssH);
            const far = Math.min(1, Math.max(0, (p.w - (dist - ringRadius)) / (2 * ringRadius)));
            const o = (1 - 0.42 * far) * opacity;
            const prev = this.last[i];
            if (Math.abs(prev[0] - p.x) > 0.05 || Math.abs(prev[1] - p.y) > 0.05) {
                el.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0) translate(-50%,-50%)`;
                prev[0] = p.x; prev[1] = p.y;
            }
            if (Math.abs(prev[2] - o) > 0.01) {
                el.style.opacity = o.toFixed(2);
                prev[2] = o;
            }
        });
    }

    dispose(): void {
        this.root.remove();
    }
}
