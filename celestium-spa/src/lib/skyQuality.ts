// Quality tiers, dynamic resolution scaling and the fps watchdog. All pure and unit-tested:
// the renderer only feeds frame times in and reads decisions out.
import type { Tier } from './glParams';

export interface DeviceInfo {
    cores: number;
    memoryGb: number | null;   // navigator.deviceMemory is Chromium-only (null on iOS Safari and Firefox)
    dpr: number;
    coarse: boolean;           // (pointer: coarse): phones and tablets
    renderer: string;          // UNMASKED_RENDERER_WEBGL, '' when unknown
}

export interface TierSpec {
    tier: Tier;
    textureSet: '2k' | '4k';
    maxDpr: number;            // cap on devicePixelRatio before render scale
    bloom: 'none' | 'quarter'; // quarter = blurred at 1/4 resolution
    cloudShell: boolean;       // cloud parallax layer
    grain: boolean;
}

export const TIERS: Record<Tier, TierSpec> = {
    lite:      { tier: 'lite',      textureSet: '2k', maxDpr: 1,   bloom: 'none',    cloudShell: false, grain: false },
    standard:  { tier: 'standard',  textureSet: '2k', maxDpr: 1.5, bloom: 'quarter', cloudShell: true,  grain: true },
    cinematic: { tier: 'cinematic', textureSet: '4k', maxDpr: 2,   bloom: 'quarter', cloudShell: true,  grain: true },
};

export const isSoftwareRenderer = (renderer: string): boolean =>
    /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render/i.test(renderer);

export function pickTier(d: DeviceInfo): Tier {
    if (isSoftwareRenderer(d.renderer)) return 'lite';
    if (d.coarse) return d.cores >= 6 && (d.memoryGb ?? 4) >= 3 ? 'standard' : 'lite';
    return d.cores >= 8 && (d.memoryGb ?? 8) >= 8 && d.dpr <= 2 ? 'cinematic' : 'standard';
}

// ---- dynamic resolution scaling -------------------------------------------------------------
// rAF intervals cannot show GPU headroom (they sit at the vsync interval), so the controller
// only drops when frames are late and probes back up slowly while they are on time.
//
// Lowering the resolution only helps when the pixels are what make the frames late. When JavaScript is the bottleneck
// (a slow CPU, or a phone under thermal throttling) fewer pixels change nothing and just look worse, so the controller
// first asks which side holds the frame rate up. It knows the page's own draw time and, where the browser offers a
// timer (EXT_disjoint_timer_query_webgl2), the GPU's: the slower of the two sets the pace. Neither is the whole frame:
// the interval snaps to the vsync (33 ms for 18 ms of work) and the browser's own compositing, which grows with the
// canvas, is in neither number. So when neither fills a good part of the interval, what is left is presentation and
// the pixels are blamed; only when JavaScript clearly is the slower stage does the controller hold.
export interface DrsState { scale: number; sinceChangeMs: number }

export interface DrsSample {
    p50Ms: number;                 // median frame interval over the window
    cpuP50Ms: number;              // median time in the page's draw code per frame
    gpuP50Ms: number | null;       // median GPU time per frame, null when the browser has no timer
}

export const DRS_CFG = {
    targetMs: 18,            // a bit over one 60 Hz frame
    min: 0.5,
    max: 1,
    down: 0.1,
    up: 0.05,
    upCooldownMs: 4000,
    downCooldownMs: 1000,
    fillShare: 0.3,          // a stage that takes this share of the interval is a bottleneck candidate (draw() is only part of the main thread's work, so already a lot)
};

export type Bound = 'cpu' | 'gpu';

// Without a timer the GPU's time is unknown and counts as zero: JavaScript is blamed when it fills its share, the pixels otherwise.
export function boundBy(s: DrsSample): Bound {
    const gpu = s.gpuP50Ms ?? 0;
    if (Math.max(s.cpuP50Ms, gpu) < DRS_CFG.fillShare * s.p50Ms) return 'gpu';
    return s.cpuP50Ms > gpu ? 'cpu' : 'gpu';
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export const initialDrs = (): DrsState => ({ scale: DRS_CFG.max, sinceChangeMs: DRS_CFG.upCooldownMs });

// Call once per evaluation window with the window's numbers and its length. capMs is the page's own frame cap, 0 for
// none: the 30 fps wallpaper's frames are on time at its cap, or up to a quarter over it (they are the display's frames:
// 40 ms on a 75 Hz screen), so only later ones are late, and any on-time one lets the resolution creep back.
export function stepDrs(s: DrsState, sample: DrsSample, dtMs: number, capMs = 0): DrsState {
    const c = DRS_CFG;
    const since = s.sinceChangeMs + dtMs;
    const bound = boundBy(sample);
    const lateMs = capMs > 0 ? capMs * 1.25 : c.targetMs;
    const onTimeMs = capMs > 0 ? lateMs : c.targetMs * 0.95;
    if (sample.p50Ms > lateMs && bound === 'gpu' && s.scale > c.min && since >= c.downCooldownMs) {
        return { scale: Math.max(c.min, round2(s.scale - c.down)), sinceChangeMs: 0 };
    }
    // creeping back up: when frames are comfortably fast, or when the pixels were never the problem (the CPU is)
    if ((sample.p50Ms <= onTimeMs || bound === 'cpu') && s.scale < c.max && since >= c.upCooldownMs) {
        return { scale: Math.min(c.max, round2(s.scale + c.up)), sinceChangeMs: 0 };
    }
    return { scale: s.scale, sinceChangeMs: since };
}

// ---- watchdog: sustained < 20 fps for 5 s means a permanent fall back to Canvas 2D ----------
export const WATCHDOG = { minFps: 20, seconds: 5, ignoreAboveMs: 1000 };

export interface WatchdogState { secMs: number; secFrames: number; lowSecs: number; tripped: boolean }

export const initialWatchdog = (): WatchdogState => ({ secMs: 0, secFrames: 0, lowSecs: 0, tripped: false });

export function stepWatchdog(s: WatchdogState, frameMs: number): WatchdogState {
    if (s.tripped) return s;
    // A gap this long is a backgrounded tab or a debugger pause, not slowness.
    if (frameMs >= WATCHDOG.ignoreAboveMs) return { ...s, secMs: 0, secFrames: 0 };
    let { secMs, secFrames, lowSecs } = s;
    secMs += frameMs;
    secFrames += 1;
    if (secMs >= 1000) {
        lowSecs = (secFrames * 1000) / secMs < WATCHDOG.minFps ? lowSecs + 1 : 0;
        secMs = 0;
        secFrames = 0;
    }
    return { secMs, secFrames, lowSecs, tripped: lowSecs >= WATCHDOG.seconds };
}
