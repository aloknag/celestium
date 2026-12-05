import type { SkyState } from './sky';

// The seam between the pure sky model and a renderer. The Canvas 2D renderer (drawSky) is the
// permanent fallback; the WebGL2 renderer implements this interface behind a lazy import().

export interface GlFrame {
    date: Date;            // model time (live clock plus any scrub offset)
    frozen: boolean;       // MONTH / YEAR: the Earth's spin is held, like the 2D wheel, while the Sun and Moon walk the ring
    sky: SkyState;
    tSec: number;          // real seconds since the page started: drives twinkle and sway
    dtMs: number;          // real milliseconds since the previous frame
    reduced: boolean;      // prefers-reduced-motion: no sway, twinkle, drift or intro
}

export interface SkyRenderer {
    resize(width: number, height: number, dpr: number): void;
    draw(frame: GlFrame): void;
    dispose(): void;
}
