import { describe, it, expect } from 'vitest';
import {
    DRS_CFG, TIERS, WATCHDOG, boundBy, initialDrs, initialWatchdog, isSoftwareRenderer, pickTier, stepDrs, stepWatchdog,
} from './skyQuality';
import type { DeviceInfo, DrsSample, DrsState, WatchdogState } from './skyQuality';

const dev = (o: Partial<DeviceInfo> = {}): DeviceInfo =>
    ({ cores: 8, memoryGb: 8, dpr: 1, coarse: false, renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)', ...o });

describe('isSoftwareRenderer', () => {
    it.each([
        'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
        'llvmpipe (LLVM 15.0.7, 256 bits)',
        'Microsoft Basic Render Driver',
        'Mesa Software Rasterizer',
    ])('treats %s as software', r => expect(isSoftwareRenderer(r)).toBe(true));

    it.each(['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Apple GPU', 'Mali-G78', ''])(
        'does not flag %s', r => expect(isSoftwareRenderer(r)).toBe(false));
});

describe('pickTier', () => {
    it('software rendering is always Lite', () => {
        expect(pickTier(dev({ renderer: 'SwiftShader' }))).toBe('lite');
        expect(pickTier(dev({ coarse: true, renderer: 'llvmpipe' }))).toBe('lite');
    });
    it('a capable phone gets Standard, a weak one Lite', () => {
        expect(pickTier(dev({ coarse: true, cores: 8, memoryGb: 6, dpr: 3 }))).toBe('standard');
        expect(pickTier(dev({ coarse: true, cores: 8, memoryGb: null, dpr: 3 }))).toBe('standard'); // iOS hides memory
        expect(pickTier(dev({ coarse: true, cores: 4, memoryGb: 3, dpr: 2 }))).toBe('lite');
        expect(pickTier(dev({ coarse: true, cores: 8, memoryGb: 2, dpr: 2 }))).toBe('lite');
    });
    it('a strong desktop gets Cinematic, a modest one Standard', () => {
        expect(pickTier(dev({ cores: 12, memoryGb: 16, dpr: 1 }))).toBe('cinematic');
        expect(pickTier(dev({ cores: 4, memoryGb: 8 }))).toBe('standard');
        expect(pickTier(dev({ cores: 12, memoryGb: 16, dpr: 3 }))).toBe('standard'); // too many pixels
    });
});

describe('TIERS', () => {
    it('Lite is 2k with no bloom blur; Cinematic is the only 4k tier', () => {
        expect(TIERS.lite.textureSet).toBe('2k');
        expect(TIERS.lite.bloom).toBe('none');
        expect(TIERS.standard.textureSet).toBe('2k');
        expect(TIERS.cinematic.textureSet).toBe('4k');
    });
    it('the pixel budget grows with the tier', () => {
        expect(TIERS.lite.maxDpr).toBeLessThanOrEqual(TIERS.standard.maxDpr);
        expect(TIERS.standard.maxDpr).toBeLessThanOrEqual(TIERS.cinematic.maxDpr);
    });
});

describe('boundBy: is it the CPU or the GPU that holds the frame rate?', () => {
    it('with a GPU timer the slower of the page\'s draw time and the GPU\'s time sets the pace', () => {
        expect(boundBy({ p50Ms: 33, cpuP50Ms: 3, gpuP50Ms: 28 })).toBe('gpu');
        expect(boundBy({ p50Ms: 33, cpuP50Ms: 14, gpuP50Ms: 4 })).toBe('cpu');
        expect(boundBy({ p50Ms: 33, cpuP50Ms: 30, gpuP50Ms: 5 })).toBe('cpu');
    });

    it('a frame the vsync stretched is still read right: 4 ms of JavaScript and 13 ms of GPU in a 33 ms interval are the pixels (measured: 1920x1080 at 2x, Cinematic)', () => {
        expect(boundBy({ p50Ms: 33.1, cpuP50Ms: 3.85, gpuP50Ms: 13.29 })).toBe('gpu');
    });

    it('when neither stage fills a good part of the interval, what is left is presentation, which grows with the pixels', () => {
        expect(boundBy({ p50Ms: 50, cpuP50Ms: 3.3, gpuP50Ms: 1.4 })).toBe('gpu');
        expect(boundBy({ p50Ms: 50, cpuP50Ms: 3.3, gpuP50Ms: null })).toBe('gpu');
    });

    it('without a timer it reads the CPU time per frame: a big share of the frame is the CPU', () => {
        expect(boundBy({ p50Ms: 33, cpuP50Ms: 12, gpuP50Ms: null })).toBe('cpu');        // 4x CPU throttle on a phone-sized view
        expect(boundBy({ p50Ms: 33, cpuP50Ms: 3, gpuP50Ms: null })).toBe('gpu');         // a 4K-class canvas on an integrated GPU
        expect(boundBy({ p50Ms: 33, cpuP50Ms: 33 * DRS_CFG.fillShare, gpuP50Ms: null })).toBe('cpu');
    });
});

describe('dynamic resolution scaling', () => {
    // a window that looks GPU-bound: slow frames, little CPU time
    const gpuBound = (p50Ms: number): DrsSample => ({ p50Ms, cpuP50Ms: 2, gpuP50Ms: null });
    const evalAt = (s: DrsState, p50: number, dt = 500): DrsState => stepDrs(s, gpuBound(p50), dt);

    it('starts at full resolution', () => expect(initialDrs().scale).toBe(DRS_CFG.max));

    it('steps down while frames are slow, and never below the floor', () => {
        let s = initialDrs();
        let prev = s.scale;
        for (let i = 0; i < 60; i++) {
            s = evalAt(s, 30);
            expect(s.scale).toBeLessThanOrEqual(prev);
            expect(s.scale).toBeGreaterThanOrEqual(DRS_CFG.min);
            prev = s.scale;
        }
        expect(s.scale).toBe(DRS_CFG.min);
    });

    it('does nothing while frames sit inside the target', () => {
        let s = initialDrs();
        for (let i = 0; i < 20; i++) s = evalAt(s, 16.7);
        expect(s.scale).toBe(DRS_CFG.max);
    });

    it('creeps back up when frames are comfortably fast, but only after the cooldown', () => {
        let s: DrsState = { scale: 0.7, sinceChangeMs: 0 };
        s = evalAt(s, 16.7, 500);
        expect(s.scale).toBe(0.7);                       // too soon after the last change
        for (let i = 0; i < 40; i++) s = evalAt(s, 16.7, 500);
        expect(s.scale).toBeGreaterThan(0.7);
        expect(s.scale).toBeLessThanOrEqual(DRS_CFG.max);
    });

    it('a slow frame window right after a step up pulls it back down', () => {
        let s: DrsState = { scale: 0.8, sinceChangeMs: DRS_CFG.upCooldownMs };
        s = evalAt(s, 16.7);
        const up = s.scale;
        s = evalAt({ ...s, sinceChangeMs: DRS_CFG.downCooldownMs }, 26);
        expect(up).toBeGreaterThan(0.8);
        expect(s.scale).toBeLessThan(up);
    });

    describe('simulated sequences: pixels are only lowered when pixels are the problem', () => {
        // The frame time the page would show at a given scale, for a CPU cost and a GPU cost at full resolution.
        const frame = (scale: number, cpuMs: number, gpuFullMs: number, timer: boolean): DrsSample => {
            const gpu = gpuFullMs * scale * scale;                     // fill cost follows the pixel count
            return { p50Ms: Math.max(16.7, cpuMs * 2.4, gpu), cpuP50Ms: cpuMs, gpuP50Ms: timer ? gpu : null };
        };
        const run = (s: DrsState, evaluations: number, cpuMs: number, gpuFullMs: number, timer: boolean) => {
            const scales: number[] = [];
            for (let i = 0; i < evaluations; i++) { s = stepDrs(s, frame(s.scale, cpuMs, gpuFullMs, timer), 500); scales.push(s.scale); }
            return { s, scales };
        };

        it.each([[true], [false]])('CPU-bound (4x throttle: 13 ms of JavaScript, 33 ms frames), GPU timer %s: the scale holds at 1 for a minute', (timer) => {
            const { scales, s } = run(initialDrs(), 120, 13, 4, timer);
            expect(Math.min(...scales)).toBe(DRS_CFG.max);
            expect(s.scale).toBe(DRS_CFG.max);
        });

        it.each([[true], [false]])('CPU-bound however slow the frames are (6x: 31 ms of JavaScript, 74 ms frames), timer %s: still no lowering', (timer) => {
            expect(run(initialDrs(), 120, 31, 4, timer).s.scale).toBe(DRS_CFG.max);
        });

        it.each([[true], [false]])('GPU-bound (a 4K-class canvas: 40 ms of fill at full size, 3 ms of JavaScript), timer %s: it steps down until the frames fit, and stops', (timer) => {
            const { s, scales } = run(initialDrs(), 60, 3, 40, timer);
            expect(scales[0]).toBeLessThan(DRS_CFG.max);
            expect(s.scale).toBeLessThan(0.8);
            expect(s.scale).toBeGreaterThanOrEqual(DRS_CFG.min);
            expect(frame(s.scale, 3, 40, timer).p50Ms).toBeLessThanOrEqual(DRS_CFG.targetMs + 3);   // within a step of the target
        });

        it('GPU-bound in a way no scale can fix (200 ms of fill) it goes to the floor and no further', () => {
            expect(run(initialDrs(), 80, 3, 200, true).s.scale).toBe(DRS_CFG.min);
        });

        it('a scale lowered while the GPU was the problem comes back when the CPU becomes the problem', () => {
            let r = run(initialDrs(), 40, 3, 40, true);
            expect(r.s.scale).toBeLessThan(0.8);
            r = run(r.s, 80, 20, 4, true);                                // now the JavaScript is slow and the GPU is idle
            expect(r.s.scale).toBe(DRS_CFG.max);
        });
    });
});

describe('a capped page (the 30 fps wallpaper) is not slow at its cap', () => {
    const CAP = 1000 / 30;
    // a machine with time to spare: the GPU works 4 ms of each frame, JavaScript 3
    const capped = (p50Ms: number): DrsSample => ({ p50Ms, cpuP50Ms: 3, gpuP50Ms: 4 });
    const run = (s: DrsState, p50: number, evals: number, capMs = CAP): DrsState => {
        for (let i = 0; i < evals; i++) s = stepDrs(s, capped(p50), 500, capMs);
        return s;
    };

    it('keeps the full resolution on frames at the cap, or a quarter over it (40 ms on a 75 Hz screen)', () => {
        expect(run(initialDrs(), CAP, 100).scale).toBe(1);
        expect(run(initialDrs(), 40, 100).scale).toBe(1);
    });

    it('would blur those same frames if it did not know about the cap', () => {
        expect(run(initialDrs(), CAP, 100, 0).scale).toBe(DRS_CFG.min);
    });

    it('still lowers the pixels when frames miss the cap, and creeps back once they are on time again', () => {
        const slow = run(initialDrs(), 50, 4);
        expect(slow.scale).toBeLessThan(1);
        expect(run(slow, CAP, 100).scale).toBe(1);
    });

    it('never trips the watchdog at the cap, and still does when the page cannot keep 20 fps', () => {
        const watch = (ms: number, seconds: number) => {
            let w = initialWatchdog();
            for (let t = 0; t < seconds * 1000; t += ms) w = stepWatchdog(w, ms);
            return w;
        };
        expect(watch(CAP, 120).tripped).toBe(false);
        expect(watch(40, 120).tripped).toBe(false);
        expect(watch(1000 / 15, 8).tripped).toBe(true);
    });
});

describe('FPS watchdog (sustained < 20 fps for 5 s ⇒ fall back)', () => {
    const feed = (s: WatchdogState, frameMs: number, totalMs: number): WatchdogState => {
        for (let t = 0; t < totalMs; t += frameMs) s = stepWatchdog(s, frameMs);
        return s;
    };

    it('uses the numbers from the brief', () => {
        expect(WATCHDOG.minFps).toBe(20);
        expect(WATCHDOG.seconds).toBe(5);
    });
    it('never trips at 60 fps', () => expect(feed(initialWatchdog(), 16.7, 60000).tripped).toBe(false));
    it('does not trip at 15 fps for 4 s', () => expect(feed(initialWatchdog(), 66.7, 4000).tripped).toBe(false));
    it('trips at 15 fps held for 6 s', () => expect(feed(initialWatchdog(), 66.7, 6000).tripped).toBe(true));
    it('one 800 ms hitch in a healthy run does not trip', () => {
        let s = feed(initialWatchdog(), 16.7, 10000);
        s = stepWatchdog(s, 800);
        expect(feed(s, 16.7, 10000).tripped).toBe(false);
    });
    it('ignores gaps of a second or more (a backgrounded tab)', () => {
        let s = initialWatchdog();
        for (let i = 0; i < 20; i++) s = stepWatchdog(s, 5000);
        expect(s.tripped).toBe(false);
    });
    it('recovery resets the count: 3 s slow, then fast, then slow again never reaches 5 s in a row', () => {
        let s = feed(initialWatchdog(), 100, 3000);
        s = feed(s, 16.7, 3000);
        s = feed(s, 100, 3000);
        expect(s.tripped).toBe(false);
    });
    it('stays tripped once tripped', () => {
        const s = feed(feed(initialWatchdog(), 66.7, 6000), 16.7, 20000);
        expect(s.tripped).toBe(true);
    });
});
