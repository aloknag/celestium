// GPU time per frame, where the browser offers it: EXT_disjoint_timer_query_webgl2 (Chromium on desktop and Android;
// not Safari or Firefox). The resolution controller uses it to tell a GPU-bound frame from a CPU-bound one. Queries
// finish a few frames after they are issued, so they are collected from a small pool, oldest first, and a result
// that the GPU flags as disjoint (a clock change, a context hiccup) is thrown away.

interface TimerExt { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

const MAX_IN_FLIGHT = 4;

export class GpuTimer {
    private readonly gl: WebGL2RenderingContext;
    private readonly ext: TimerExt | null;
    private readonly pool: WebGLQuery[] = [];
    private readonly inflight: WebGLQuery[] = [];
    private current: WebGLQuery | null = null;
    last: number | null = null;                 // milliseconds of the newest finished measurement

    constructor(gl: WebGL2RenderingContext) {
        this.gl = gl;
        this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
    }

    get supported(): boolean { return this.ext !== null; }

    // Bracket the frame's GL work. A frame is skipped (not measured) while too many queries are still pending.
    begin(): void {
        const { gl, ext } = this;
        if (!ext || this.current || this.inflight.length >= MAX_IN_FLIGHT) return;
        const q = this.pool.pop() ?? gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        this.current = q;
    }

    end(): void {
        const { gl, ext } = this;
        if (!ext || !this.current) return;
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        this.inflight.push(this.current);
        this.current = null;
    }

    // Once a frame, before begin(): collect what has finished.
    poll(): void {
        const { gl, ext } = this;
        if (!ext) return;
        while (this.inflight.length > 0) {
            const q = this.inflight[0];
            if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
            this.inflight.shift();
            if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) this.last = Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6;
            this.pool.push(q);
        }
    }

    dispose(): void {
        for (const q of [...this.pool, ...this.inflight, ...(this.current ? [this.current] : [])]) this.gl.deleteQuery(q);
        this.pool.length = 0;
        this.inflight.length = 0;
        this.current = null;
    }
}
