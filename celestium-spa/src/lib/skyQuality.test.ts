import { describe, it, expect } from 'vitest';
import {
    DRS_CFG, TIERS, WATCHDOG, initialDrs, initialWatchdog, isSoftwareRenderer, pickTier, stepDrs, stepWatchdog,
} from './skyQuality';
import type { DeviceInfo, DrsState, WatchdogState } from './skyQuality';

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

describe('dynamic resolution scaling', () => {
    const evalAt = (s: DrsState, p50: number, dt = 500): DrsState => stepDrs(s, p50, dt);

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
