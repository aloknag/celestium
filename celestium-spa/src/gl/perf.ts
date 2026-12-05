// Frame-time bookkeeping for the GPU landing: feeds the dynamic-resolution controller and the fps watchdog
// (both pure, in src/lib/skyQuality.ts), and with ?perf=1 shows a small overlay and exposes the numbers to the
// probe (scripts/perf/fps-probe.mjs) as window.__celestium.
import { FrameWindow } from '../lib/perfStats';
import type { FrameStats } from '../lib/perfStats';
import { boundBy, initialDrs, initialWatchdog, stepDrs, stepWatchdog } from '../lib/skyQuality';
import type { Bound, DrsSample, DrsState, WatchdogState } from '../lib/skyQuality';

const EVAL_MS = 500;                  // how often the resolution controller looks at the median frame time
const IGNORE_MS = 1000;               // a gap this long is a backgrounded tab, not slowness
const GRACE_MS = 2500;                // after the textures are in: shader compiles, uploads and the ignition are not the steady state

export interface PerfFacts {
    tier: string;
    renderer: string;
    dpr: number;                      // devicePixelRatio
    canvasDpr: number;                // device pixels per CSS pixel after the tier's cap
}

export interface PerfSnapshot extends FrameStats {
    cpuP50: number;                   // ms of JavaScript + command submission per frame
    cpuP95: number;
    gpuP50: number | null;            // GPU ms per frame, when the browser has a timer
    bound: Bound;                     // what holds the frame rate up, as the resolution controller reads it
    scale: number;                    // render scale chosen by the controller
    renderW: number;
    renderH: number;
    readyMs: number | null;           // page start to textures decoded and uploaded
    fallback: boolean;
    tier: string;
    renderer: string;
    dpr: number;
    canvasDpr: number;
    frames: number;
}

export interface PerfAction { scale?: number; fallback?: boolean }

export class PerfMonitor {
    private readonly win = new FrameWindow(300);
    private readonly cpu = new FrameWindow(300);
    private readonly gpu = new FrameWindow(300);
    private drs: DrsState = initialDrs();
    private wd: WatchdogState = initialWatchdog();
    private sinceEval = 0;
    private frames = 0;
    private armedAt: number | null = null;
    private facts: PerfFacts;
    private text: HTMLPreElement | null = null;
    private shownAt = 0;
    scale = 1;
    readyMs: number | null = null;
    renderW = 0;
    renderH = 0;

    private readonly capMs: number;   // the page's own frame cap (the wallpaper's 30 fps), 0 for none

    constructor(facts: PerfFacts, capMs = 0) {
        this.facts = facts;
        this.capMs = capMs;
    }

    // The scene is ready: the resolution controller and the watchdog start judging after a short grace period.
    arm(now: number): void {
        this.readyMs = now;
        this.armedAt = now;
    }

    // One call per rendered frame. dtMs is the rAF interval, cpuMs the time spent in draw().
    frame(dtMs: number, cpuMs: number, now: number, gpuMs: number | null): PerfAction {
        this.frames++;
        if (dtMs >= IGNORE_MS) { this.sinceEval = 0; return {}; }
        this.win.push(dtMs);
        this.cpu.push(cpuMs);
        if (gpuMs !== null) this.gpu.push(gpuMs);
        if (this.armedAt === null || now - this.armedAt < GRACE_MS) return {};
        this.wd = stepWatchdog(this.wd, dtMs);
        if (this.wd.tripped) return { fallback: true };
        this.sinceEval += dtMs;
        if (this.sinceEval >= EVAL_MS) {
            const before = this.drs.scale;
            this.drs = stepDrs(this.drs, this.sample(), this.sinceEval, this.capMs);
            this.sinceEval = 0;
            if (this.drs.scale !== before) { this.scale = this.drs.scale; return { scale: this.drs.scale }; }
        }
        return {};
    }

    setDpr(dpr: number, canvasDpr: number): void {
        this.facts = { ...this.facts, dpr, canvasDpr };
    }

    // What the resolution controller looks at: the frame, JavaScript and (with a timer) GPU medians.
    private sample(): DrsSample {
        const g = this.gpu.stats();
        return { p50Ms: this.win.stats().p50, cpuP50Ms: this.cpu.stats().p50, gpuP50Ms: g.n >= 20 ? g.p50 : null };
    }

    reset(): void {
        this.win.clear();
        this.cpu.clear();
        this.gpu.clear();
        this.frames = 0;
    }

    snapshot(): PerfSnapshot {
        const s = this.win.stats(), c = this.cpu.stats(), sm = this.sample();
        return {
            ...s, cpuP50: c.p50, cpuP95: c.p95, gpuP50: sm.gpuP50Ms, bound: boundBy(sm), scale: this.scale, renderW: this.renderW, renderH: this.renderH,
            readyMs: this.readyMs, fallback: this.wd.tripped, frames: this.frames, ...this.facts,
        };
    }

    // ?perf=1: the numbers on screen, a button that copies them as JSON, and window.__celestium for the probe.
    mount(host: HTMLElement): () => void {
        const w = window as unknown as { __celestium?: unknown };
        w.__celestium = { perf: () => this.snapshot(), reset: () => this.reset() };
        const wrap = document.createElement('div');       // .gl-root scopes the GPU landing's stylesheet
        wrap.className = 'gl-root';
        const box = document.createElement('div');
        box.className = 'pointer-events-auto absolute bottom-24 right-3 z-30 rounded border border-[rgba(190,205,255,0.18)] bg-[rgba(8,11,22,0.78)] p-2 font-sky-mono text-[10px] leading-snug text-night-text';
        box.dataset.sky = 'perf';
        const text = document.createElement('pre');
        text.className = 'm-0 whitespace-pre font-sky-mono';
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'copy JSON';
        button.className = 'mt-1 rounded border border-[rgba(190,205,255,0.25)] px-2 py-0.5 text-night-sun';
        button.addEventListener('click', () => {
            const json = JSON.stringify(this.snapshot(), null, 1);
            navigator.clipboard?.writeText(json).catch(() => { window.prompt('Copy the numbers', json); });
        });
        box.append(text, button);
        wrap.appendChild(box);
        host.appendChild(wrap);
        this.text = text;
        return () => { wrap.remove(); this.text = null; };                   // window.__celestium stays: after a fallback it still tells the probe why
    }

    // Cheap enough to call every frame: it only touches the DOM four times a second.
    paint(now: number): void {
        if (!this.text || now - this.shownAt < 250) return;
        this.shownAt = now;
        const s = this.snapshot();
        const f = (x: number, d = 1) => x.toFixed(d);
        this.text.textContent = [
            `${f(s.fps, 0)} fps   p50 ${f(s.p50)}  p95 ${f(s.p95)}  max ${f(s.max)} ms`,
            `cpu p50 ${f(s.cpuP50, 2)}  p95 ${f(s.cpuP95, 2)} ms   gpu ${s.gpuP50 === null ? 'n/a' : f(s.gpuP50, 2)}  ${s.bound}-bound`,
            `${s.tier}  dpr ${f(s.dpr)} (canvas ${f(s.canvasDpr)})  scale ${f(s.scale, 2)}  ${s.renderW}x${s.renderH}`,
            `ready ${s.readyMs === null ? '-' : f(s.readyMs, 0) + ' ms'}  frames ${s.frames}${s.fallback ? '  FALLBACK' : ''}`,
            s.renderer,
        ].join('\n');
    }
}
