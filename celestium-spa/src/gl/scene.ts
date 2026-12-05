// The scene: owns every GPU resource and draws one frame from a SceneState. All astronomy and camera
// maths is done by the caller (pure functions in src/lib); this file only turns numbers into pixels.
//
// Pass order: sky (Milky Way) -> stars -> Earth -> Moon -> hairlines -> Sun, all into one HDR target at
// the render scale; then an optional quarter-resolution bloom and ONE composite pass to the canvas. My Sky
// (s.horizon) leaves the Earth and the Moon ring out and draws the air and the ground over what it has drawn.
import { project } from '../lib/mat4';
import { EDGE_SLACK_PX, maskAlpha } from '../lib/skyMask';
import type { Rect } from '../lib/skyOverlayModel';
import { RING_FLOATS, buildRing } from '../lib/skyRing';
import type { Mat3, Vec3 } from '../lib/vec';
import type { Mat4 } from '../lib/mat4';
import type { TierSpec } from '../lib/skyQuality';
import { makeBuffer, makeVao } from './core/buffers';
import type { GlCtx } from './core/context';
import { freeTarget, makeTarget } from './core/fbo';
import type { Target } from './core/fbo';
import { createProgram } from './core/program';
import { GpuTimer } from './core/timer';
import type { Prog } from './core/program';
import { solidTexture } from './core/textures';
import type { MapName } from './assets';
import { ATMOSPHERE_FS } from './shaders/atmosphere';
import { BILLBOARD_VS } from './shaders/common';
import { EARTH_FS } from './shaders/earth';
import { LINES_FS, LINES_VS } from './shaders/lines';
import { MOON_FS } from './shaders/moon';
import { PLANETS_FS, PLANETS_VS, PLANET_HALO_REACH, PLANET_RING_PX } from './shaders/planets';
import { BLUR_FS, BRIGHT_FS, COMPOSITE_FS, FULLSCREEN_VS } from './shaders/post';
import { SKY_FS, STARS_FS, STARS_VS } from './shaders/sky';
import { SUN_FS } from './shaders/sun';

export interface Fx { sun: number; ring: number; moon: number; stars: number; milkyWay: number; earth: number; lights: number; atmosphere: number }

// One wanderer to draw: where (on the ring, scene units), its colour and brightness, and its size on the screen (CSS px).
export interface PlanetDraw { pos: Vec3; tint: Vec3; gain: number; coreCss: number; halo: number; hi: number }

export interface SceneState {
    // camera
    vp: Mat4; proj: Mat4; viewRot: Mat3;
    eye: Vec3; right: Vec3; up: Vec3; fwd: Vec3;
    tan: [number, number]; shift: [number, number]; mirror: boolean; fovYDeg: number; dist: number;
    // dial layout in CSS px
    cssW: number; cssH: number; cx: number; cy: number; rz: number;
    // bodies (Earth radius = 1)
    sunDir: Vec3; sunPos: Vec3; earthRot: Mat3; youEF: Vec3;
    moonPos: Vec3; moonRot: Mat3; moonRadius: number; earthshine: number;
    skyRot: Mat3; sceneToGal: Mat3;
    ringRadius: number; moonRingRadius: number; sunLon: number; sunSector: [number, number];
    planets: PlanetDraw[];                                    // the wanderers with any light to show, at most five
    // animation
    timeSec: number; cloudSpin: number; twinkle: boolean;
    fx: Fx;
    texFade: Record<MapName, number>;
    faintFade: number;                                        // the decorative faint stars fade in (0..1) once they are loaded
    grid: boolean;
    rects: Rect[];                                            // overlay text and controls: the ring hairline fades near them
    ppu: number;                                              // Earth radius in CSS px, for screen-space sizes
    sunHalf: number;                                          // the Sun glyph's half size, scene units
    // My Sky: the viewer stands at the origin and looks out. null in the Earth views.
    horizon: { zenith: Vec3; day: number; dusk: number; tick: number; moonHalf: number } | null;
    // System: the Earth drawn away from the middle and small, the orbits and sight lines. null in the Earth views.
    system: { earthAt: Vec3; earthK: number; m: number; orbits: Float32Array<ArrayBuffer>; ready: number; lines: Float32Array<ArrayBuffer>; lineCount: number } | null;
    dim: number; zoom: Vec3;                                  // the move between the two: how bright, and the point pushed towards (uv x, y) and how far
    // The Instrument's dial (gl/stage.ts): its hairlines, and how bright the ring, Moon ring, arc and ticks stay.
    stage?: { lines: { arc: Float32Array<ArrayBuffer>; ticks: Float32Array<ArrayBuffer> }; m: number; ringGain: number; moonGain: number; arcGain: number; tickGain: number } | null;
}

// Where the galactic centre sits in the ESO panorama (u). Longitude increases to the left.
const MW_GC_U = 0.49;
const MW_GAIN = 0.5;
const EXPOSURE = 1.0;
const MASK_MOVE_PX = 0.25;          // the hairline's fade is judged again once the ring has moved this far on the screen (see updateMask)

type Slot = 'sky' | 'stars' | 'earth' | 'moon' | 'sun' | 'planets' | 'lines' | 'bright' | 'blur' | 'composite';

export class Scene {
    private readonly gl: WebGL2RenderingContext;
    private readonly tier: TierSpec;
    private readonly hdr: boolean;
    private readonly p = {} as Record<Slot, Prog>;
    private readonly empty: WebGLVertexArrayObject;
    private readonly gpu: GpuTimer;
    private starVao: WebGLVertexArrayObject | null = null;
    private starCount = 0;
    private faintVao: WebGLVertexArrayObject | null = null;
    private faintCount = 0;
    private readonly ringVao: WebGLVertexArrayObject;
    private readonly ringCount: number;
    private readonly ringData: Float32Array;                   // unit ring: ax ay az bx by bz r g b a lon kind per instance
    private readonly maskBuf: WebGLBuffer;
    private readonly mask: Float32Array<ArrayBuffer>;
    private readonly maskProbes: number[];                       // a dozen segments spread round both rings: where they are says whether the ring has moved
    private readonly maskSeen = { step: 1, rects: null as Rect[] | null, w: 0, h: 0, R: 0, moonR: 0, at: new Float64Array(24) };   // what the last full mask update looked at
    private readonly tex = {} as Record<MapName, WebGLTexture>;
    private readonly planetPos = new Float32Array(20);          // the planets' uniform arrays: five vec4 each, reused every frame
    private readonly planetTint = new Float32Array(20);
    private readonly planetShape = new Float32Array(20);
    private planetShown: PlanetDraw[] | null = null;          // whose values the planets' uniforms hold
    private readonly fixed: WebGLBuffer[] = [];                // the still buffers behind the ring's and the stars' arrays, for dispose()
    private atmosphere: Prog | null = null;                    // made the first time My Sky is drawn
    private hairs: { orbit: WebGLVertexArrayObject; extra: WebGLVertexArrayObject; orbitBuf: WebGLBuffer; extraBuf: WebGLBuffer; ones: WebGLBuffer; uploaded: number } | null = null;   // System's, made when first drawn
    private stageHairs: ReturnType<Scene['makeStageHairs']> | null = null;   // the Instrument's, made when first drawn
    private target: Target | null = null;
    private bloomA: Target | null = null;
    private bloomB: Target | null = null;
    private canvasW = 1;
    private canvasH = 1;
    private scale = 1;

    constructor(ctx: GlCtx, tier: TierSpec) {
        this.gl = ctx.gl;
        this.tier = tier;
        this.hdr = ctx.caps.floatTarget;
        this.gpu = new GpuTimer(ctx.gl);
        const gl = this.gl;
        this.p.sky = createProgram(gl, 'sky', FULLSCREEN_VS, SKY_FS);
        this.p.stars = createProgram(gl, 'stars', STARS_VS, STARS_FS);
        this.p.earth = createProgram(gl, 'earth', BILLBOARD_VS, EARTH_FS);
        this.p.moon = createProgram(gl, 'moon', BILLBOARD_VS, MOON_FS);
        this.p.sun = createProgram(gl, 'sun', BILLBOARD_VS, SUN_FS);
        this.p.planets = createProgram(gl, 'planets', PLANETS_VS, PLANETS_FS);
        this.p.lines = createProgram(gl, 'lines', LINES_VS, LINES_FS);
        this.p.bright = createProgram(gl, 'bright', FULLSCREEN_VS, BRIGHT_FS);
        this.p.blur = createProgram(gl, 'blur', FULLSCREEN_VS, BLUR_FS);
        this.p.composite = createProgram(gl, 'composite', FULLSCREEN_VS, COMPOSITE_FS);

        const empty = gl.createVertexArray();
        if (!empty) throw new Error('createVertexArray failed');
        this.empty = empty;

        const ring = buildRing(1, 1);                          // unit rings, scaled by uScale and uMoonScale
        this.ringCount = ring.count;
        this.ringData = ring.data;
        this.mask = new Float32Array(new ArrayBuffer(ring.count * 4)).fill(1);
        this.maskProbes = [0, 45, 90, 135, 180, 225, 270, 315, 0, 45, 90, 135].map((i, k) => (k < 8 ? i : ring.count - 180 + i));
        this.maskBuf = makeBuffer(gl, this.mask, gl.DYNAMIC_DRAW);
        const rb = makeBuffer(gl, ring.data);
        this.fixed.push(rb);
        const S = 48;
        this.ringVao = makeVao(gl, [
            { buffer: rb, loc: 0, size: 3, stride: S, offset: 0, divisor: 1 },
            { buffer: rb, loc: 1, size: 3, stride: S, offset: 12, divisor: 1 },
            { buffer: rb, loc: 2, size: 4, stride: S, offset: 24, divisor: 1 },
            { buffer: rb, loc: 3, size: 2, stride: S, offset: 40, divisor: 1 },
            { buffer: this.maskBuf, loc: 4, size: 1, divisor: 1 },
        ]);

        // Stand-ins until the real maps arrive: a deep-ocean blue, no lights, no cloud, mid grey, black sky.
        this.tex.earthDay = solidTexture(gl, [20, 40, 80, 255]);
        this.tex.earthLights = solidTexture(gl, [0, 0, 0, 255]);
        this.tex.clouds = solidTexture(gl, [0, 0, 0, 255]);
        this.tex.moon = solidTexture(gl, [140, 140, 140, 255]);
        this.tex.milkyWay = solidTexture(gl, [0, 0, 0, 255]);
    }

    setTexture(name: MapName, tex: WebGLTexture): void {
        this.gl.deleteTexture(this.tex[name]);
        this.tex[name] = tex;
    }

    setStars(data: ArrayBuffer, count: number): void {
        const gl = this.gl;
        const b = makeBuffer(gl, data);
        this.fixed.push(b);
        this.starVao = makeVao(gl, [
            { buffer: b, loc: 0, size: 3, type: gl.SHORT, normalized: true, stride: 8, offset: 0 },
            { buffer: b, loc: 1, size: 2, type: gl.UNSIGNED_BYTE, normalized: true, stride: 8, offset: 6 },
        ]);
        this.starCount = count;
    }

    // The decorative faint stars: the same point sprites in a second buffer, drawn after the catalogue and faded in on their own.
    setFaintStars(data: ArrayBuffer, count: number): void {
        const gl = this.gl;
        const b = makeBuffer(gl, data);
        this.fixed.push(b);
        this.faintVao = makeVao(gl, [
            { buffer: b, loc: 0, size: 3, type: gl.SHORT, normalized: true, stride: 8, offset: 0 },
            { buffer: b, loc: 1, size: 2, type: gl.UNSIGNED_BYTE, normalized: true, stride: 8, offset: 6 },
        ]);
        this.faintCount = count;
    }

    // canvasW/H are device pixels of the canvas; scale is the dynamic resolution factor.
    resize(canvasW: number, canvasH: number, scale: number): void {
        const gl = this.gl;
        this.canvasW = canvasW;
        this.canvasH = canvasH;
        this.scale = scale;
        const w = Math.max(2, Math.round(canvasW * scale)), h = Math.max(2, Math.round(canvasH * scale));
        if (this.target && this.target.w === w && this.target.h === h) return;
        if (this.target) freeTarget(gl, this.target);
        if (this.bloomA) freeTarget(gl, this.bloomA);
        if (this.bloomB) freeTarget(gl, this.bloomB);
        this.target = makeTarget(gl, w, h, this.hdr, true);
        if (this.tier.bloom === 'quarter') {
            const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
            this.bloomA = makeTarget(gl, bw, bh, this.hdr, false);
            this.bloomB = makeTarget(gl, bw, bh, this.hdr, false);
        } else {
            this.bloomA = this.bloomB = null;
        }
    }

    // Fade the hairline where it would meet the screen edge or the overlay text. Each segment is judged at its middle.
    // The fade is a smooth function of where a segment is on the screen, so it is worked out again only once the ring
    // has moved a quarter of a pixel (the probe segments tell) or the text rectangles, the screen or the ring's size
    // changed: a camera at rest, a frozen sky and the slow sway skip most frames.
    private updateMask(s: SceneState): void {
        const seen = this.maskSeen;
        const step = (s.system && s.system.m < 1) || (s.stage && s.stage.m < 1) ? 4 : 1;   // a move: judge every fourth segment
        let stale = seen.step !== step || seen.rects !== s.rects || seen.w !== s.cssW || seen.h !== s.cssH
            || Math.abs(seen.R - s.ringRadius) > 1e-6 || Math.abs(seen.moonR - s.moonRingRadius) > 1e-6;
        for (let k = 0; k < this.maskProbes.length && !stale; k++) {
            const p = this.segmentAt(this.maskProbes[k], s);
            stale = Math.abs(p.x - seen.at[2 * k]) > MASK_MOVE_PX || Math.abs(p.y - seen.at[2 * k + 1]) > MASK_MOVE_PX;
        }
        if (!stale) return;
        const m = this.mask;
        const d = this.ringData, z = s.horizon?.zenith, f = s.fwd;
        for (let i = 0; i < this.ringCount; i += step) {
            const o = i * RING_FLOATS;
            // My Sky: under the horizon or behind the viewer is not drawn, which is cheap to know without projecting
            if (z !== undefined && (d[o] * z[0] + d[o + 1] * z[1] + d[o + 2] * z[2] < 0 || d[o] * f[0] + d[o + 1] * f[1] + d[o + 2] * f[2] <= 0)) { m[i] = 0; continue; }
            const p = this.segmentAt(i, s);
            const alpha = maskAlpha(p.x, p.y, s.cssW, s.cssH, s.rects, EDGE_SLACK_PX);
            if (step === 1) m[i] = alpha; else m.fill(alpha, i, i + step);       // a call per segment costs a phone in Stand, where this runs often
        }
        seen.step = step;
        const gl = this.gl;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.maskBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, m);
        this.maskProbes.forEach((i, k) => { const p = this.segmentAt(i, s); seen.at[2 * k] = p.x; seen.at[2 * k + 1] = p.y; });
        seen.rects = s.rects; seen.w = s.cssW; seen.h = s.cssH; seen.R = s.ringRadius; seen.moonR = s.moonRingRadius;
    }

    // Where the middle of ring segment i is on the screen (CSS px).
    private segmentAt(i: number, s: SceneState): { x: number; y: number } {
        const d = this.ringData, o = i * RING_FLOATS;
        const sc = d[o + 11] > 3.5 ? s.moonRingRadius : s.ringRadius;
        return project(s.vp, [((d[o] + d[o + 3]) / 2) * sc, ((d[o + 1] + d[o + 4]) / 2) * sc, ((d[o + 2] + d[o + 5]) / 2) * sc], s.cssW, s.cssH);
    }

    // How much of the ecliptic ring (one digit 0-9 per degree) and of the Moon ring (per 2 degrees) is drawn:
    // published for the overlap check. The ring is the first 360 instances, the Moon ring the last 180.
    ringVisibility(): { ring: string; moon: string } {
        let ring = '', moon = '';
        for (let i = 0; i < 360; i++) ring += Math.round(this.mask[i] * 9);
        for (let i = this.ringCount - 180; i < this.ringCount; i++) moon += Math.round(this.mask[i] * 9);
        return { ring, moon };
    }

    // GPU milliseconds per frame (newest finished measurement), or null when the browser has no timer.
    gpuMs(): number | null { return this.gpu.last; }

    get renderSize(): { w: number; h: number } {
        return { w: this.target?.w ?? 0, h: this.target?.h ?? 0 };
    }

    private bind(slot: number, tex: WebGLTexture | null, p: Prog, name: string): void {
        const gl = this.gl;
        gl.activeTexture(gl.TEXTURE0 + slot);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(p.loc(name), slot);
    }

    private billboard(p: Prog, s: SceneState, center: Vec3, half: number): void {
        const gl = this.gl;
        gl.uniformMatrix4fv(p.loc('uVP'), false, s.vp);
        gl.uniform3fv(p.loc('uCenter'), center);
        gl.uniform3fv(p.loc('uRight'), s.right);
        gl.uniform3fv(p.loc('uUp'), s.up);
        gl.uniform1f(p.loc('uHalf'), half);
    }

    draw(s: SceneState): void {
        const gl = this.gl;
        const t = this.target;
        if (!t) return;
        this.gpu.poll();
        this.gpu.begin();
        const dpr = this.canvasW / s.cssW;
        const px = dpr * this.scale;                              // render-target pixels per CSS pixel
        const tanHalf = Math.tan((s.fovYDeg * Math.PI) / 360);
        const pixAt = (d: number) => (2 * d * tanHalf) / t.h;     // world units per render-target pixel at distance d
        const quad = (r: number, d: number) => (r / Math.sqrt(Math.max(1 - (r * r) / (d * d), 0.05))) * 1.14;

        // ---- scene pass ---------------------------------------------------------------------
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        gl.viewport(0, 0, t.w, t.h);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.clearColor(0, 0, 0, 1);
        gl.clearDepth(1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.bindVertexArray(this.empty);

        const cxT = s.cx * px, cyT = t.h - s.cy * px;             // dial centre, GL pixel space
        this.updateMask(s);

        // sky
        {
            const p = this.p.sky;
            gl.useProgram(p.p);
            gl.depthMask(false);
            gl.uniform2f(p.loc('uRes'), t.w, t.h);
            gl.uniform2fv(p.loc('uShift'), s.shift);
            gl.uniform2fv(p.loc('uTan'), s.tan);
            gl.uniform1f(p.loc('uMirror'), s.mirror ? -1 : 1);
            gl.uniform3fv(p.loc('uRight'), s.right);
            gl.uniform3fv(p.loc('uUp'), s.up);
            gl.uniform3fv(p.loc('uFwd'), s.fwd);
            gl.uniformMatrix3fv(p.loc('uSceneToGal'), false, s.sceneToGal);
            gl.uniform1f(p.loc('uGain'), MW_GAIN * s.fx.milkyWay * s.texFade.milkyWay);
            gl.uniform1f(p.loc('uGcU'), MW_GC_U);
            gl.uniform2f(p.loc('uCenter'), cxT, cyT);
            gl.uniform1f(p.loc('uRadius'), s.rz * px);
            this.bind(0, this.tex.milkyWay, p, 'uMilky');
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        // stars: additive points at infinity
        if (this.starVao && this.starCount > 0) {
            const p = this.p.stars;
            gl.useProgram(p.p);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            gl.uniformMatrix3fv(p.loc('uSkyRot'), false, s.skyRot);
            gl.uniformMatrix3fv(p.loc('uView'), false, s.viewRot);
            gl.uniformMatrix4fv(p.loc('uProj'), false, s.proj);
            gl.uniform1f(p.loc('uPx'), px);
            gl.uniform1f(p.loc('uTime'), s.twinkle ? s.timeSec : 0);
            gl.uniform1f(p.loc('uGain'), s.fx.stars);
            gl.bindVertexArray(this.starVao);
            gl.drawArrays(gl.POINTS, 0, this.starCount);
            gl.bindVertexArray(this.empty);
        }
        if (this.starVao && this.faintVao && this.faintCount > 0 && s.faintFade > 0) {
            const p = this.p.stars;
            gl.useProgram(p.p);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            gl.uniform1f(p.loc('uGain'), s.fx.stars * s.faintFade);
            gl.bindVertexArray(this.faintVao);
            gl.drawArrays(gl.POINTS, 0, this.faintCount);
            gl.bindVertexArray(this.empty);
        }

        // planets: premultiplied alpha, depth tested and written
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        // Far body first: each body's edge is anti-aliased by its own coverage, so the nearer one must blend over the
        // farther one's finished pixels. Drawn the other way round the Moon would overwrite the Earth's soft limb with
        // hard steps where it passes behind it.
        const moonDist = Math.hypot(s.eye[0] - s.moonPos[0], s.eye[1] - s.moonPos[1], s.eye[2] - s.moonPos[2]);
        const at: Vec3 = s.system?.earthAt ?? [0, 0, 0], k = s.system?.earthK ?? 1;
        const earthDist = s.system ? Math.hypot(s.eye[0] - at[0], s.eye[1] - at[1], s.eye[2] - at[2]) : s.dist;

        const drawEarth = () => {   // Earth (radius 1 at the origin, or System's); the quad also covers the atmosphere's outer glow
            const p = this.p.earth;
            gl.useProgram(p.p);
            this.billboard(p, s, at, quad(1.3 * k, earthDist));
            gl.uniform3fv(p.loc('uAt'), at);
            gl.uniform1f(p.loc('uK'), k);
            gl.uniform3fv(p.loc('uEye'), s.eye);
            gl.uniform3fv(p.loc('uSun'), s.sunDir);
            gl.uniformMatrix3fv(p.loc('uEarthRot'), false, s.earthRot);
            gl.uniform1f(p.loc('uPix'), pixAt(earthDist) / k);
            gl.uniform3fv(p.loc('uYou'), s.youEF);
            gl.uniform1f(p.loc('uCloudSpin'), s.cloudSpin);
            gl.uniform1f(p.loc('uTime'), s.twinkle ? s.timeSec : 0);
            gl.uniform4f(p.loc('uFx'), s.fx.earth, s.fx.lights * s.texFade.earthLights, s.fx.atmosphere, s.texFade.earthDay);
            gl.uniform1f(p.loc('uShell'), this.tier.cloudShell ? 1 : 0);
            gl.uniform1f(p.loc('uGrid'), s.grid ? 1 : 0);
            this.bind(0, this.tex.earthDay, p, 'uDay');
            this.bind(1, this.tex.earthLights, p, 'uLights');
            this.bind(2, this.tex.clouds, p, 'uClouds');
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };

        const drawMoon = () => {   // Moon at its true size ratio
            const p = this.p.moon;
            const d = moonDist;
            gl.useProgram(p.p);
            this.billboard(p, s, s.moonPos, s.horizon ? s.horizon.moonHalf : quad(s.moonRadius, d) * 1.1);
            gl.uniform1f(p.loc('uDisc'), s.horizon ? s.horizon.moonHalf / s.moonRadius : 0);
            gl.uniform3fv(p.loc('uEye'), s.eye);
            gl.uniform3fv(p.loc('uSun'), s.sunDir);
            gl.uniformMatrix3fv(p.loc('uMoonRot'), false, s.moonRot);
            gl.uniform1f(p.loc('uRadius'), s.moonRadius);
            gl.uniform1f(p.loc('uPix'), pixAt(d));
            gl.uniform1f(p.loc('uEarthshine'), s.earthshine);
            gl.uniform2f(p.loc('uFx'), s.fx.moon, s.texFade.moon);
            this.bind(0, this.tex.moon, p, 'uMoon');
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };

        if (s.horizon) drawMoon();
        else if (moonDist > earthDist) { drawMoon(); drawEarth(); } else { drawEarth(); drawMoon(); }

        // hairlines and the Sun: additive, depth tested, no depth write
        gl.depthMask(false);
        gl.blendFunc(gl.ONE, gl.ONE);
        {
            const p = this.p.lines;
            gl.useProgram(p.p);
            gl.uniformMatrix4fv(p.loc('uVP'), false, s.vp);
            gl.uniform1f(p.loc('uScale'), s.ringRadius);
            gl.uniform1f(p.loc('uMoonScale'), s.moonRingRadius);
            gl.uniform1f(p.loc('uCss'), px);
            gl.uniform2f(p.loc('uRes'), t.w, t.h);
            gl.uniform1f(p.loc('uHair'), Math.max(1, 1.0 * px));      // one CSS pixel, at least one device pixel
            gl.uniform1f(p.loc('uSunLon'), s.sunLon);
            gl.uniform2fv(p.loc('uSector'), s.sunSector);
            gl.uniform1f(p.loc('uReveal'), s.fx.ring);
            gl.uniform1f(p.loc('uGain'), s.stage?.ringGain ?? 1);
            gl.uniform1f(p.loc('uMoonGain'), s.stage ? s.stage.moonGain / s.stage.ringGain : 1);
            gl.uniform1f(p.loc('uSkyTick'), s.horizon?.tick ?? 0);
            gl.bindVertexArray(this.ringVao);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.horizon || s.system ? this.ringCount - 180 : this.ringCount);   // no Moon ring there
            if (s.system) this.drawSystemLines(s, s.system, p);
            if (s.stage) this.drawStageLines(s, s.stage, p, px);
            gl.bindVertexArray(this.empty);
        }
        {
            const p = this.p.sun;
            gl.useProgram(p.p);
            this.billboard(p, s, s.sunPos, s.sunHalf);
            gl.uniform1f(p.loc('uIntensity'), s.fx.sun);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        if (s.planets.length > 0) {                                // the wanderers: one instanced draw, screen-sized discs at their depth on the ring
            const p = this.p.planets;
            const n = Math.min(5, s.planets.length);
            const fill = this.planetShown !== s.planets;            // the uniforms stay with the program: filled again when the planets' data is new
            this.planetShown = s.planets;
            for (let i = 0; fill && i < n; i++) {
                const q = s.planets[i];
                const d = s.horizon ? Math.max(0.1, q.pos[0] * s.fwd[0] + q.pos[1] * s.fwd[1] + q.pos[2] * s.fwd[2])   // My Sky: the same size across a wide view
                    : Math.hypot(s.eye[0] - q.pos[0], s.eye[1] - q.pos[1], s.eye[2] - q.pos[2]);
                const halfCss = Math.max(q.coreCss * PLANET_HALO_REACH, PLANET_RING_PX + 8);
                const o = i * 4;
                this.planetPos.set(q.pos, o);
                this.planetPos[o + 3] = halfCss * ((2 * d * tanHalf) / s.cssH);     // world units per CSS px at that depth
                this.planetTint.set(q.tint, o);
                this.planetTint[o + 3] = q.gain;
                this.planetShape[o] = q.coreCss / halfCss;
                this.planetShape[o + 1] = q.halo;
                this.planetShape[o + 2] = q.hi;
                this.planetShape[o + 3] = 1 / halfCss;
            }
            gl.useProgram(p.p);
            gl.uniformMatrix4fv(p.loc('uVP'), false, s.vp);
            gl.uniform3fv(p.loc('uRight'), s.right);
            gl.uniform3fv(p.loc('uUp'), s.up);
            if (fill) {
                gl.uniform4fv(p.loc('uPos'), this.planetPos);
                gl.uniform4fv(p.loc('uTint'), this.planetTint);
                gl.uniform4fv(p.loc('uShape'), this.planetShape);
            }
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        }
        gl.disable(gl.DEPTH_TEST);
        if (s.horizon) this.drawAtmosphere(s, s.horizon);
        gl.disable(gl.BLEND);
        gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);

        // ---- post -----------------------------------------------------------------------------
        let bloomTex: WebGLTexture | null = null;
        if (this.bloomA && this.bloomB) {
            const a = this.bloomA, b = this.bloomB;
            gl.viewport(0, 0, a.w, a.h);
            gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo);
            gl.useProgram(this.p.bright.p);
            gl.uniform2f(this.p.bright.loc('uTexel'), 1 / t.w, 1 / t.h);
            gl.uniform1f(this.p.bright.loc('uThreshold'), 1.0);
            this.bind(0, t.tex, this.p.bright, 'uScene');
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            gl.useProgram(this.p.blur.p);
            gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo);
            gl.uniform2f(this.p.blur.loc('uDir'), 1 / a.w, 0);
            this.bind(0, a.tex, this.p.blur, 'uSrc');
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo);
            gl.uniform2f(this.p.blur.loc('uDir'), 0, 1 / b.h);
            this.bind(0, b.tex, this.p.blur, 'uSrc');
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            bloomTex = a.tex;
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.canvasW, this.canvasH);
        const c = this.p.composite;
        gl.useProgram(c.p);
        this.bind(0, t.tex, c, 'uScene');
        this.bind(1, bloomTex ?? t.tex, c, 'uBloom');
        gl.uniform1f(c.loc('uBloomAmt'), bloomTex ? 0.34 : 0);
        gl.uniform1f(c.loc('uGrain'), this.tier.grain && s.twinkle ? 0.018 : this.tier.grain ? 0.012 : 0);
        gl.uniform1f(c.loc('uTime'), s.timeSec);
        gl.uniform2f(c.loc('uRes'), this.canvasW, this.canvasH);
        gl.uniform2f(c.loc('uCenter'), s.cx * dpr, this.canvasH - s.cy * dpr);
        gl.uniform1f(c.loc('uRadius'), s.rz * dpr);
        gl.uniform1f(c.loc('uExposure'), EXPOSURE);
        gl.uniform1f(c.loc('uDim'), s.dim);
        gl.uniform3fv(c.loc('uZoom'), s.zoom);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.gpu.end();
    }

    // The Instrument's calendar arc (two pixels wide) and ticks, through the same hairline program, never faded by text.
    private drawStageLines(s: SceneState, stage: NonNullable<SceneState['stage']>, p: Prog, px: number): void {
        const gl = this.gl;
        const h = (this.stageHairs ??= this.makeStageHairs());
        if (h.from !== stage.lines) {                              // built again only when α, or the meridian, has moved
            h.from = stage.lines;
            gl.bindBuffer(gl.ARRAY_BUFFER, h.arcBuf);
            gl.bufferData(gl.ARRAY_BUFFER, stage.lines.arc, gl.DYNAMIC_DRAW);
            gl.bindBuffer(gl.ARRAY_BUFFER, h.tickBuf);
            gl.bufferData(gl.ARRAY_BUFFER, stage.lines.ticks, gl.DYNAMIC_DRAW);
        }
        gl.uniform1f(p.loc('uMoonScale'), s.ringRadius);
        gl.uniform1f(p.loc('uMoonGain'), 1);
        gl.uniform1f(p.loc('uReveal'), 2);
        gl.uniform1f(p.loc('uHair'), Math.max(1.5, 2.0 * px));
        gl.uniform1f(p.loc('uGain'), stage.arcGain * stage.m);
        gl.bindVertexArray(h.arc);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stage.lines.arc.length / RING_FLOATS);
        gl.uniform1f(p.loc('uHair'), Math.max(1, 1.0 * px));
        gl.uniform1f(p.loc('uGain'), stage.tickGain * stage.m);
        gl.bindVertexArray(h.ticks);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stage.lines.ticks.length / RING_FLOATS);
    }

    private makeStageHairs() {
        const gl = this.gl, S = RING_FLOATS * 4;
        const arcBuf = gl.createBuffer()!, tickBuf = gl.createBuffer()!;
        const ones = makeBuffer(gl, new Float32Array(512).fill(1));       // never faded: more than the arc's 360 segments
        const vao = (buffer: WebGLBuffer) => makeVao(gl, [
            { buffer, loc: 0, size: 3, stride: S, offset: 0, divisor: 1 },
            { buffer, loc: 1, size: 3, stride: S, offset: 12, divisor: 1 },
            { buffer, loc: 2, size: 4, stride: S, offset: 24, divisor: 1 },
            { buffer, loc: 3, size: 2, stride: S, offset: 40, divisor: 1 },
            { buffer: ones, loc: 4, size: 1, divisor: 1 },
        ]);
        return { arc: vao(arcBuf), ticks: vao(tickBuf), arcBuf, tickBuf, ones, from: null as NonNullable<SceneState['stage']>['lines'] | null };
    }

    // System's orbits and sight lines, through the same hairline program: whole (no ignition reveal), never faded by text.
    private drawSystemLines(s: SceneState, sys: NonNullable<SceneState['system']>, p: Prog): void {
        const gl = this.gl;
        const h = (this.hairs ??= this.makeHairs(sys));
        if (h.uploaded !== sys.ready) {
            gl.bindBuffer(gl.ARRAY_BUFFER, h.orbitBuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, sys.orbits);
            h.uploaded = sys.ready;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, h.extraBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, sys.lines, 0, sys.lineCount * RING_FLOATS);
        gl.uniform1f(p.loc('uMoonScale'), s.ringRadius);
        gl.uniform1f(p.loc('uMoonGain'), 1);
        gl.uniform1f(p.loc('uReveal'), 2);
        gl.uniform1f(p.loc('uGain'), sys.m);
        gl.bindVertexArray(h.orbit);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sys.ready * (sys.orbits.length / RING_FLOATS / 6));     // six orbits, so many segments each
        gl.uniform1f(p.loc('uGain'), 1);
        gl.bindVertexArray(h.extra);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sys.lineCount);
    }

    private makeHairs(sys: NonNullable<SceneState['system']>) {
        const gl = this.gl, S = RING_FLOATS * 4;
        const orbitBuf = makeBuffer(gl, sys.orbits, gl.DYNAMIC_DRAW), extraBuf = makeBuffer(gl, sys.lines, gl.DYNAMIC_DRAW);
        // never faded by text: a mask of ones, so the vertex layout is the ring's and the driver compiles nothing new mid-move
        const ones = makeBuffer(gl, new Float32Array(sys.orbits.length / RING_FLOATS).fill(1));
        const vao = (buffer: WebGLBuffer) => makeVao(gl, [
            { buffer, loc: 0, size: 3, stride: S, offset: 0, divisor: 1 },
            { buffer, loc: 1, size: 3, stride: S, offset: 12, divisor: 1 },
            { buffer, loc: 2, size: 4, stride: S, offset: 24, divisor: 1 },
            { buffer, loc: 3, size: 2, stride: S, offset: 40, divisor: 1 },
            { buffer: ones, loc: 4, size: 1, divisor: 1 },
        ]);
        return { orbit: vao(orbitBuf), extra: vao(extraBuf), orbitBuf, extraBuf, ones, uploaded: -1 };
    }

    private drawAtmosphere(s: SceneState, h: NonNullable<SceneState['horizon']>): void {
        const gl = this.gl;
        const p = (this.atmosphere ??= createProgram(gl, 'atmosphere', FULLSCREEN_VS, ATMOSPHERE_FS));
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(p.p);
        gl.uniform2fv(p.loc('uTan'), s.tan);
        gl.uniform3fv(p.loc('uRight'), s.right);
        gl.uniform3fv(p.loc('uUp'), s.up);
        gl.uniform3fv(p.loc('uFwd'), s.fwd);
        gl.uniform3fv(p.loc('uZenith'), h.zenith);
        gl.uniform3fv(p.loc('uSun'), s.sunDir);
        gl.uniform2f(p.loc('uLight'), h.day, h.dusk);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    dispose(): void {
        const gl = this.gl;
        if (this.atmosphere) gl.deleteProgram(this.atmosphere.p);
        if (this.stageHairs) { const h = this.stageHairs; gl.deleteVertexArray(h.arc); gl.deleteVertexArray(h.ticks); gl.deleteBuffer(h.arcBuf); gl.deleteBuffer(h.tickBuf); gl.deleteBuffer(h.ones); }
        if (this.hairs) { gl.deleteVertexArray(this.hairs.orbit); gl.deleteVertexArray(this.hairs.extra); gl.deleteBuffer(this.hairs.orbitBuf); gl.deleteBuffer(this.hairs.extraBuf); gl.deleteBuffer(this.hairs.ones); }
        for (const k of Object.keys(this.p) as Slot[]) gl.deleteProgram(this.p[k].p);
        for (const k of Object.keys(this.tex) as MapName[]) gl.deleteTexture(this.tex[k]);
        if (this.target) freeTarget(gl, this.target);
        if (this.bloomA) freeTarget(gl, this.bloomA);
        if (this.bloomB) freeTarget(gl, this.bloomB);
        this.gpu.dispose();
        gl.deleteBuffer(this.maskBuf);
        for (const b of this.fixed) gl.deleteBuffer(b);
        gl.deleteVertexArray(this.ringVao);
        if (this.starVao) gl.deleteVertexArray(this.starVao);
        if (this.faintVao) gl.deleteVertexArray(this.faintVao);
        gl.deleteVertexArray(this.empty);
    }
}
