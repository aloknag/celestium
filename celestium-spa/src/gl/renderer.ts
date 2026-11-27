// The WebGL2 SkyRenderer: turns a GlFrame (model time) into a SceneState with the pure functions in
// src/lib, owns the context lifecycle, loads the textures and keeps the DOM labels in step.
import { constellationAtLongitude, constellationSectors } from '../lib/sky';
import type { GlParams } from '../lib/glParams';
import { lookAt, mat4Mul, perspectiveShifted, project } from '../lib/mat4';
import { cameraPose, dialWeight, floatYawFor, framing, sway } from '../lib/skyCamera';
import { earthOrientation, eqjToScene, galacticToScene, geoToEarthFixed, moonState, MOON_EARTH_RATIO, sunDirection } from '../lib/skyGl';
import { pickTier, TIERS } from '../lib/skyQuality';
import type { DeviceInfo, TierSpec } from '../lib/skyQuality';
import { sectorLabels } from '../lib/skyRing';
import type { GlFrame, SkyRenderer } from '../lib/skyRenderer';
import { cross, mat3Transpose, normalize } from '../lib/vec';
import type { Vec3 } from '../lib/vec';
import { fetchBitmap, fetchManifest, fetchStars, MAP_NAMES } from './assets';
import type { MapName } from './assets';
import { createContext, watchContext } from './core/context';
import type { GlCtx } from './core/context';
import { texFromBitmap } from './core/textures';
import { Labels } from './labels';
import { Scene } from './scene';
import type { SceneState } from './scene';

export interface GlOptions {
    canvas: HTMLCanvasElement;
    host: HTMLElement;                       // parent for the DOM labels and scrims
    params: GlParams;
    onFallback: (reason: string) => void;    // the page should go back to Canvas 2D, for good
    onReady: () => void;                     // textures and stars are in: safe to reveal
}

export interface GlHandle extends SkyRenderer {
    readonly tier: TierSpec;
    readonly renderer: string;
    isReady(): boolean;
}

const READY_TIMEOUT_MS = 6000;
const TEX_FADE_S = 0.8;
const SECTORS = constellationSectors();
const norm360 = (x: number) => ((x % 360) + 360) % 360;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function sectorAt(lon: number): [number, number] {
    const l = norm360(lon);
    const s = SECTORS.find(c => (l - c.start + 360) % 360 < c.end - c.start) ?? SECTORS[0];
    return [s.start, s.end];
}

class Renderer implements GlHandle {
    readonly tier: TierSpec;
    readonly renderer: string;
    private readonly ctx: GlCtx;
    private readonly o: GlOptions;
    private scene!: Scene;
    private readonly labels: Labels;
    private readonly labelDefs = sectorLabels(1, 0.075);
    private readonly unwatch: () => void;
    private cssW = 1;
    private cssH = 1;
    private dpr = 1;
    private renderScale = 1;
    private floatYaw: number | null = null;
    private readonly cam: { pitch: number; blend: number; pitchTarget: number; blendTarget: number };
    private readonly texFade: Record<MapName, number> = { earthDay: 0, earthLights: 0, clouds: 0, moon: 0, milkyWay: 0 };
    private readonly loaded = new Set<MapName>();
    private starsLoaded = false;
    private ready = false;
    private t0 = performance.now();
    private lost = false;
    private lostCount = 0;
    private disposed = false;
    private generation = 0;
    private bodiesAt = -Infinity;

    constructor(ctx: GlCtx, o: GlOptions) {
        this.ctx = ctx;
        this.o = o;
        this.renderer = ctx.caps.renderer;
        const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null;
        const dev: DeviceInfo = {
            cores: navigator.hardwareConcurrency || 4, memoryGb: mem, dpr: window.devicePixelRatio || 1,
            coarse: window.matchMedia('(pointer: coarse)').matches, renderer: ctx.caps.renderer,
        };
        this.tier = TIERS[o.params.tier ?? pickTier(dev)];
        const pitch = o.params.pitchDeg ?? (o.params.frame === 'dial' ? 90 : 60);
        const blend = o.params.frame === 'stand' ? 1 : 0;
        this.cam = { pitch, blend, pitchTarget: pitch, blendTarget: blend };
        this.labels = new Labels(o.host, this.labelDefs);
        this.initScene();
        this.unwatch = watchContext(o.canvas, () => this.onLost(), () => this.onRestored());
        o.canvas.dataset.glTier = this.tier.tier;
        o.canvas.dataset.glRenderer = ctx.caps.renderer;
    }

    private initScene(): void {
        this.scene = new Scene(this.ctx, this.tier);
        this.loaded.clear();
        this.starsLoaded = false;
        for (const k of MAP_NAMES) this.texFade[k] = 0;
        this.generation++;
        if (this.cssW > 1) this.applySize();
        void this.loadAssets(this.generation);
    }

    private async loadAssets(gen: number): Promise<void> {
        const manifest = await fetchManifest(this.tier.textureSet);
        if (!manifest || gen !== this.generation || this.disposed) return;
        fetchStars(manifest.stars.file).then(s => {
            if (gen !== this.generation || this.disposed) return;
            this.scene.setStars(s.data, s.count);
            this.starsLoaded = true;
        }).catch(e => console.warn('stars:', e));
        for (const name of MAP_NAMES) {
            const m = manifest.maps[name];
            fetchBitmap(m.file).then(async bmp => {
                await new Promise<void>(r => requestAnimationFrame(() => r())); // spread the uploads over frames
                if (gen !== this.generation || this.disposed || this.lost) { bmp.close(); return; }
                const tex = texFromBitmap(this.ctx.gl, bmp, { kind: m.channels === 1 ? 'grey' : 'srgb', maxAniso: Math.min(8, this.ctx.caps.maxAniso) });
                bmp.close();
                this.scene.setTexture(name, tex);
                this.loaded.add(name);
            }).catch(e => console.warn(`${name}:`, e));
        }
    }

    private onLost(): void {
        this.lost = true;
        this.lostCount++;
    }

    private onRestored(): void {
        if (this.lostCount >= 2) { this.o.onFallback('context-lost-twice'); return; }
        this.lost = false;
        this.ready = false;
        this.t0 = performance.now();
        this.initScene();
    }

    isReady(): boolean { return this.ready; }

    resize(width: number, height: number, dpr: number): void {
        this.cssW = Math.max(1, width);
        this.cssH = Math.max(1, height);
        this.dpr = dpr;
        this.applySize();
    }

    private applySize(): void {
        const d = Math.min(this.dpr, this.tier.maxDpr);
        const c = this.o.canvas;
        c.width = Math.max(1, Math.round(this.cssW * d));
        c.height = Math.max(1, Math.round(this.cssH * d));
        if (!this.lost) this.scene.resize(c.width, c.height, this.renderScale);
    }

    private buildState(frame: GlFrame): SceneState {
        const f = framing(this.cssW, this.cssH);
        const eo = earthOrientation(frame.spinDate);
        const sunDir = sunDirection(frame.date);
        const moon = moonState(frame.date);
        if (this.floatYaw === null) this.floatYaw = floatYawFor(frame.sky.sunLon);

        const swing = sway(frame.tSec, frame.reduced);
        const calm = 1 - dialWeight(this.cam.pitch);              // the Dial is a flat face: it does not breathe
        const pose = cameraPose({
            pitchDeg: clamp(this.cam.pitch + swing.pitchDeg * calm, 20, 90),
            yawSwayDeg: swing.yawDeg * calm,
            frameBlend: this.cam.blend,
            floatYawDeg: this.floatYaw,
            earth: eo.matrix,
            userLonDeg: this.o.params.lon,
            standOffsetDeg: this.o.params.standSide === 'near' ? 0 : 180,
        });
        const mirror = this.o.params.handedness === 'mirror';
        const eye: Vec3 = [pose.eyeDir[0] * f.distance, pose.eyeDir[1] * f.distance, pose.eyeDir[2] * f.distance];
        const fwd: Vec3 = [-pose.eyeDir[0], -pose.eyeDir[1], -pose.eyeDir[2]];
        const right = normalize(cross(fwd, pose.up));
        const aspect = this.cssW / this.cssH;
        const proj = perspectiveShifted(f.fovYDeg, aspect, f.near, f.far, f.shiftX, f.shiftY, mirror);
        const vp = mat4Mul(proj, lookAt(eye, [0, 0, 0], pose.up));
        const tanHalf = Math.tan((f.fovYDeg * Math.PI) / 360);
        const R = f.ringRadius;
        const moonPos: Vec3 = [moon.dir[0] * f.moonRingRadius, moon.dir[1] * f.moonRingRadius, moon.dir[2] * f.moonRingRadius];

        return {
            vp, proj,
            viewRot: [right[0], pose.up[0], fwd[0] * -1, right[1], pose.up[1], fwd[1] * -1, right[2], pose.up[2], fwd[2] * -1],
            eye, right, up: pose.up, fwd, tan: [tanHalf * aspect, tanHalf], shift: [f.shiftX, f.shiftY], mirror,
            fovYDeg: f.fovYDeg, dist: f.distance,
            cssW: this.cssW, cssH: this.cssH, cx: f.cx, cy: f.cy, rz: f.rz,
            sunDir, sunPos: [sunDir[0] * R, sunDir[1] * R, sunDir[2] * R], earthRot: eo.matrix,
            youEF: geoToEarthFixed(this.o.params.lat, this.o.params.lon),
            moonPos, moonRot: moon.matrix, moonRadius: MOON_EARTH_RATIO, earthshine: moon.earthshine,
            skyRot: eqjToScene(frame.date), sceneToGal: mat3Transpose(galacticToScene(frame.date)),
            ringRadius: R, sunLon: frame.sky.sunLon, sunSector: sectorAt(frame.sky.sunLon),
            timeSec: frame.reduced ? 0 : frame.tSec, cloudSpin: frame.reduced ? 0 : frame.tSec * 1.5e-4,
            twinkle: !frame.reduced,
            fx: { sun: 1, ring: 1, moon: 1, stars: 1, milkyWay: 1, earth: 1, lights: 1, atmosphere: 1 },
            texFade: { ...this.texFade },
            grid: this.o.params.grid,
        };
    }

    // Screen positions of the bodies in CSS px, published on the canvas for tests, captures and the probe.
    private publishBodies(s: SceneState): void {
        const now = performance.now();
        if (now - this.bodiesAt < 400) return;
        this.bodiesAt = now;
        const ppu = (d: number) => (this.cssH / 2) / (d * Math.tan((s.fovYDeg * Math.PI) / 360));
        const at = (p: Vec3) => project(s.vp, p, this.cssW, this.cssH);
        const e = at([0, 0, 0]), m = at(s.moonPos), sun = at(s.sunPos);
        const dm = Math.hypot(s.eye[0] - s.moonPos[0], s.eye[1] - s.moonPos[1], s.eye[2] - s.moonPos[2]);
        const r1 = (x: number) => Math.round(x * 10) / 10;
        this.o.canvas.dataset.glBodies = JSON.stringify({
            earth: { x: r1(e.x), y: r1(e.y), r: r1(ppu(s.dist)) },
            moon: { x: r1(m.x), y: r1(m.y), r: r1(ppu(dm) * s.moonRadius) },
            sun: { x: r1(sun.x), y: r1(sun.y) },
            ring: { cx: r1(s.cx), cy: r1(s.cy), rz: r1(s.rz) },
        });
    }

    draw(frame: GlFrame): void {
        if (this.lost || this.disposed) return;
        const dt = Math.min(frame.dtMs, 100) / 1000;
        for (const k of MAP_NAMES) if (this.loaded.has(k)) this.texFade[k] = Math.min(1, this.texFade[k] + dt / TEX_FADE_S);
        const k = 1 - Math.exp(-dt / 0.3);
        this.cam.pitch += (this.cam.pitchTarget - this.cam.pitch) * k;
        this.cam.blend += (this.cam.blendTarget - this.cam.blend) * k;

        const s = this.buildState(frame);
        this.scene.draw(s);
        this.labels.update(s.vp, this.cssW, this.cssH, constellationAtLongitude(frame.sky.sunLon), s.dist, s.ringRadius, 1);
        this.publishBodies(s);

        if (!this.ready && ((this.loaded.size === MAP_NAMES.length && this.starsLoaded) || performance.now() - this.t0 > READY_TIMEOUT_MS)) {
            this.ready = true;
            this.o.canvas.dataset.glReady = '1';
            this.o.onReady();
        }
    }

    dispose(): void {
        this.disposed = true;
        this.unwatch();
        this.labels.dispose();
        if (!this.lost) this.scene.dispose();
        delete this.o.canvas.dataset.glReady;
    }
}

export async function createGlRenderer(o: GlOptions): Promise<GlHandle | null> {
    const ctx = createContext(o.canvas);
    if (!ctx) {
        o.onFallback('no-webgl2');
        return null;
    }
    try {
        return new Renderer(ctx, o);
    } catch (e) {
        console.warn('GPU renderer failed to start, staying on Canvas 2D:', e);
        o.onFallback('init-failed');
        return null;
    }
}
