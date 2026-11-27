// Frame statistics for the perf overlay, the DRS controller and the probe.

export interface FrameStats { n: number; fps: number; p50: number; p95: number; max: number }

// Linear interpolation between closest ranks (numpy's default).
export function percentile(values: readonly number[], p: number): number {
    if (values.length === 0) return 0;
    const v = [...values].sort((a, b) => a - b);
    const r = (Math.min(100, Math.max(0, p)) / 100) * (v.length - 1);
    const lo = Math.floor(r), hi = Math.ceil(r);
    return v[lo] + (v[hi] - v[lo]) * (r - lo);
}

// Fixed-size ring of the newest frame times, in ms.
export class FrameWindow {
    private readonly buf: number[] = [];
    private readonly capacity: number;
    private next = 0;

    constructor(capacity: number) {
        this.capacity = capacity;
    }

    push(ms: number): void {
        if (this.buf.length < this.capacity) this.buf.push(ms);
        else this.buf[this.next] = ms;
        this.next = (this.next + 1) % this.capacity;
    }

    clear(): void {
        this.buf.length = 0;
        this.next = 0;
    }

    stats(): FrameStats {
        const n = this.buf.length;
        if (n === 0) return { n: 0, fps: 0, p50: 0, p95: 0, max: 0 };
        const mean = this.buf.reduce((a, b) => a + b, 0) / n;
        return { n, fps: 1000 / mean, p50: percentile(this.buf, 50), p95: percentile(this.buf, 95), max: Math.max(...this.buf) };
    }
}
