// Pointer gestures on the GL canvas, one finger or the mouse: press on the Earth (or the disc inside the Moon
// ring) and drag sideways to turn time, press anywhere else and drag up or down to tilt the camera, tap twice
// to put the view back. In My Sky the ground turns time and the sky is dragged to look around; in System the Earth
// is dragged along its orbit. A tap is offered to the host first. Pure DOM plumbing: what a gesture means is decided
// by the host (the renderer).

export interface InputHost {
    pick(x: number, y: number): 'scrub' | 'tilt' | 'look';       // CSS px relative to the canvas
    grab(x: number, y: number): void;
    scrub(dx: number, dtMs: number, x: number, y: number): void;   // sideways movement since the last event, and where the pointer is
    tap(x: number, y: number): boolean;                 // a short press without a drag; true when used (no double tap then)
    release(): void;
    tilt(dy: number): void;                             // vertical movement since the last event
    look(dx: number, dy: number): void;                 // movement since the last event (My Sky)
    reset(): void;
    interact(): void;                                   // any input at all: skips the intro
}

const TAP_MAX_MS = 320;
const TAP_MAX_MOVE_PX = 8;
const DOUBLE_TAP_MS = 380;
const DOUBLE_TAP_PX = 32;

export function attachInput(canvas: HTMLCanvasElement, host: InputHost): () => void {
    let active: { id: number; kind: 'scrub' | 'tilt' | 'look'; x: number; y: number; t: number; x0: number; y0: number; t0: number } | null = null;
    let lastTap: { x: number; y: number; t: number } | null = null;
    canvas.style.touchAction = 'none';        // the page never scrolls or zooms under a finger on the sky

    const local = (e: PointerEvent) => {
        const r = canvas.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const down = (e: PointerEvent) => {
        host.interact();
        if (active || (e.pointerType === 'mouse' && e.button !== 0)) return;
        const p = local(e);
        const kind = host.pick(p.x, p.y);
        active = { id: e.pointerId, kind, x: p.x, y: p.y, t: e.timeStamp, x0: p.x, y0: p.y, t0: e.timeStamp };
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        if (kind === 'scrub') host.grab(p.x, p.y);
    };

    const move = (e: PointerEvent) => {
        const p = local(e);
        if (!active) {
            if (e.pointerType === 'mouse') { const k = host.pick(p.x, p.y); canvas.style.cursor = k === 'scrub' ? 'grab' : k === 'look' ? 'move' : 'ns-resize'; }
            return;
        }
        if (e.pointerId !== active.id) return;
        const dx = p.x - active.x, dy = p.y - active.y, dt = e.timeStamp - active.t;
        active.x = p.x; active.y = p.y; active.t = e.timeStamp;
        if (active.kind === 'scrub') host.scrub(dx, dt, p.x, p.y);
        else if (active.kind === 'look') host.look(dx, dy);
        else host.tilt(dy);
    };

    const up = (e: PointerEvent) => {
        if (!active || e.pointerId !== active.id) return;
        const a = active;
        active = null;
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        canvas.style.cursor = '';
        if (a.kind === 'scrub') host.release();
        const moved = Math.hypot(a.x - a.x0, a.y - a.y0);
        if (e.type === 'pointerup' && e.timeStamp - a.t0 < TAP_MAX_MS && moved < TAP_MAX_MOVE_PX) {
            if (host.tap(a.x, a.y)) { lastTap = null; return; }
            if (lastTap && e.timeStamp - lastTap.t < DOUBLE_TAP_MS && Math.hypot(a.x - lastTap.x, a.y - lastTap.y) < DOUBLE_TAP_PX) {
                lastTap = null;
                host.reset();
            } else {
                lastTap = { x: a.x, y: a.y, t: e.timeStamp };
            }
        }
    };

    const leave = () => { if (!active) canvas.style.cursor = ''; };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', leave);
    return () => {
        canvas.removeEventListener('pointerdown', down);
        canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('pointerup', up);
        canvas.removeEventListener('pointercancel', up);
        canvas.removeEventListener('pointerleave', leave);
        canvas.style.touchAction = '';
        canvas.style.cursor = '';
        if (active) host.release();
    };
}
