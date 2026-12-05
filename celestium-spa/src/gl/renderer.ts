// The WebGL2 SkyRenderer: turns a GlFrame (model time) into a SceneState with the pure functions in
// src/lib, owns the context lifecycle, loads the textures and keeps the DOM labels in step.
import { constellationAtLongitude, constellationSectors } from '../lib/sky';
import type { FrameMode, GlParams } from '../lib/glParams';
import { project } from '../lib/mat4';
import { buildView, cameraPose, dialWeight, standSwingStart, standTargetDeg, stepStandSwing, sway } from '../lib/skyCamera';
import type { StandSwing, View } from '../lib/skyCamera';
import { DEFAULT_PITCH_DEG, framingAt, framingSmooth, PITCH_DIAL_DEG, PITCH_MIN_DEG, SWAY_PITCH_DEG } from '../lib/skyFraming';
import type { Framing } from '../lib/skyFraming';
import { chooseFloatYaw } from '../lib/skyHeading';
import type { Heading } from '../lib/skyHeading';
import { distanceToRects, glareDim, mySkyNoteRect, overlayRects, setWallpaperOverlay, wallpaperOverlay } from '../lib/skyOverlayModel';
import type { Rect } from '../lib/skyOverlayModel';
import { earthOrientation, eqjToScene, galacticToScene, geoToEarthFixed, moonState, MOON_EARTH_RATIO, sunDirection } from '../lib/skyGl';
import type { EarthOrientation } from '../lib/skyGl';
import { memoByTime } from '../lib/skyMemo';
import { INTRO_MS, introClock, introParts, labelProgress, markIgnited, readIgnited, shouldPlayIntro } from '../lib/skyIntro';
import type { IntroParts } from '../lib/skyIntro';
import { readSettings, rememberSetting, resolveSettings } from '../lib/glSettings';
import type { GlSettings, GlUiState } from '../lib/glSettings';
import { pickTarget, pixelRay } from '../lib/skyPick';
import { dragBy, grab, initialScrub, isScrubbed, pxToMs, release, SCRUB, stepScrub } from '../lib/skyScrub';
import type { ScrubState } from '../lib/skyScrub';
import { moonGlyph } from '../lib/skyMoonGlyph';
import { HIGHLIGHT_MS, highlightLevel } from '../lib/skyPlanetLook';
import { altAz } from '../lib/skyHorizon';
import { ORBIT_BODIES, systemNote } from '../lib/skySystem';
import { RING_FLOATS } from '../lib/skyRing';
import { defaultLook, dragLook, easeLook, keyLook, onGround, riseInMs, riseText, scrubSign, skyFov, skyNote } from '../lib/skyMySky';
import type { Look, LookKey, Place } from '../lib/skyMySky';
import { planetMemo, wanderersAt } from '../lib/skyPlanets';
import type { PlanetName, Wanderer } from '../lib/skyPlanets';
import { initialSpin, stepSpin } from '../lib/skySpin';
import { idleKeyHold, stepKeyHold } from '../lib/skyTimeKeys';
import { initialTour, stepTour } from '../lib/skyTour';
import type { TourState } from '../lib/skyTour';
import type { KeyHold } from '../lib/skyTimeKeys';
import type { SpinState } from '../lib/skySpin';
import { pickTier, TIERS } from '../lib/skyQuality';
import type { DeviceInfo, TierSpec } from '../lib/skyQuality';
import { sectorLabels } from '../lib/skyRing';
import { gapDeg, stageFraming, stageMarks, stagePose, STAGE_MS } from './stage';
import type { Stage } from './stage';
import { StageLabels } from './stageLabels';
import type { StageLabel } from './stageLabels';
import type { GlFrame, SkyRenderer } from '../lib/skyRenderer';
import { mat3Apply, mat3Transpose, normalize } from '../lib/vec';
import type { Mat3, Vec3 } from '../lib/vec';
import { fetchBitmap, fetchManifest, fetchStars, MAP_NAMES } from './assets';
import type { MapName } from './assets';
import { createContext, reenableExtensions, watchContext } from './core/context';
import type { GlCtx } from './core/context';
import { texFromBitmap } from './core/textures';
import { attachInput } from './input';
import { attachKeys } from './keys';
import type { Keys } from './keys';
import { Labels } from './labels';
import { MySkyLayer, SKY_RADIUS, SKY_TICK } from './mysky';
import { SystemLayer } from './system';
import type { Spot, SystemFrame } from './system';
import type { MySkyFrame } from './mysky';
import { PerfMonitor } from './perf';
import { WALLPAPER_FRAME_MS } from '../lib/skyPacer';
import { budgetRatio } from '../lib/wallpaperStage';
import type { WallpaperKit } from '../lib/wallpaperKit';
import { PlanetLayer } from './planets';
import { Scene } from './scene';
import type { SceneState } from './scene';

export interface GlOptions {
    canvas: HTMLCanvasElement;
    host: HTMLElement;                       // parent for the DOM labels and scrims
    params: GlParams;
    onFallback: (reason: string, slow?: boolean) => void;   // the page should go back to Canvas 2D, for good (a wallpaper retries after slow)
    onReady: () => void;                     // textures and stars are in: safe to reveal
    wallpaper?: WallpaperKit;                // ?wallpaper=1: its first view and layout (its own chunk)
}

export interface GlHandle extends SkyRenderer {
    readonly tier: TierSpec;
    readonly renderer: string;
    isReady(): boolean;
    reveal(): void;                          // the GPU canvas is on screen: play the ignition (first visit only)
    step(dtMs: number, modelMs: number): number;   // advance the time controls; the offset (model ms) to add to the clock
    isScrubbed(): boolean;                   // the clock shows a time the user turned to: SIMULATED
    isPaused(): boolean;                     // Space: the sky is held at one instant: PAUSED
    togglePause(): void;                     // Space (or the Menu row); pausing again eases back to now
    now(): void;                             // N: ease back to the live sky, whatever was turned or paused
    frame(): FrameMode;                      // which frame the camera is heading for
    setFrame(f: FrameMode): void;
    setStage(stage: Stage | null): void;     // the Instrument (/cosmos): hold the sky now on its dial, or give the view back
    // What the Menu shows: its settings (Earth, Auto tour) live and remembered, and whether time is paused.
    readonly getUi: () => GlUiState;
    setSetting<K extends keyof GlSettings>(key: K, value: GlSettings[K]): void;
    readonly subscribe: (listener: () => void) => () => void;
    wanderers(): Wanderer[];                 // the five planets at the instant on screen (a scrub or a pause included): the Menu's Wanderers
    highlight(name: PlanetName): void;       // a Menu row was chosen: ring that planet and hold its name for a few seconds
    locate(): void;                          // the Menu's "Use my location": asked only now, kept only in memory
}

const READY_TIMEOUT_MS = 6000;
const TEX_FADE_S = 0.8;
const FAINT_FADE_S = 1.2;
const TILT_DEG_PER_PX = 0.25;
const ALL_ON: IntroParts = { sun: 1, ring: 1, moon: 1, stars: 1, milkyWay: 1, earth: 1, lights: 1, atmosphere: 1, title: 0 };
const TOUCH_EVENTS = ['pointerdown', 'pointermove', 'wheel', 'touchstart', 'keydown'] as const;
const SUN_GLOW = 0.5;                            // Earth radii: where the Sun's glow has faded out
const SKY_MOVE_MS = 1000;                        // into or out of My Sky: dips to dark half way
const GROUND_PX = 0.35;                          // dragging the ground turns time as if the Earth there were this big (of the short side)
const SKY_ARIA = 'The sky from your pin. Drag the sky, or Shift with the arrows, to look around; drag the ground to turn time. Left and Right arrows turn time, N returns to now, Space pauses, M opens the menu.';
const EARTH_ARIA = 'Live model of the sky: the Earth at the centre, the Sun and Moon on the ecliptic ring, the constellations around it. Left and Right arrows turn time, N returns to now, Space pauses, M opens the menu.';
const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const SECTORS = constellationSectors();
const SYSTEM_MOVE_MS = 1500;                     // the move to the Sun's side and back
const SYSTEM_KEY_X = 144;                        // an arrow in System: a day a tap, up to ten weeks a second
const SYSTEM_SCRUB_MS = 730 * 86400e3;           // and a drag along the orbit reaches two years either way
const YEAR_MS = 365.256 * 86400e3;
const STAGE_ARIA = 'The sky now, from above the ecliptic with the vernal equinox at the top: the Earth at the centre, the Moon around it, the Sun on the ring beside the calendar arc, the constellations outside.';
const SYSTEM_ARIA = 'The sky seen from the Sun: the planets on their orbits, not to scale, inside the zodiac. Drag the Earth along its orbit to turn time, drag elsewhere to tilt and turn, tap the Earth to come back. Left and Right arrows turn time, N returns to now, Space pauses, M opens the menu.';
const smoother = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (t * 6 - 15) + 10); };
const rounded = (per: number) => (x: number) => Math.round(x * per) / per;     // the published geometry's precision
const r1 = rounded(10), r2 = rounded(100), r5 = rounded(1e5);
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
    private readonly labelDefs = sectorLabels(1, 0);
    private readonly unwatch: () => void;
    private cssW = 1;
    private cssH = 1;
    private dpr = 1;
    private renderScale = 1;
    private heading: Heading | null = null;             // chosen once per size: the Float camera is inertial
    private headingMirror = false;                      // the mirror the heading was chosen for
    private settings: GlSettings;
    private ui: GlUiState;
    private paused: { ms: number } | null = null;     // Space: the instant the sky is held at
    private keyHold: KeyHold = idleKeyHold;
    private readonly keys: Keys;
    private tour: TourState = initialTour;
    private touched = false;                          // pointer, touch, wheel or key input since the last frame: stops the tour
    private revealed = false;                         // the GPU canvas is on screen
    private readonly onTouch = (): void => { this.touched = true; };
    private lastMs = 0;                                // the instant drawn last frame
    private lastModelMs = 0;                          // the model clock last frame (before any turn of time)
    private readonly storage: Storage | null;
    private readonly listeners = new Set<() => void>();
    private swing: StandSwing;
    private rects: Rect[] = [];
    private sunDim = 1;
    private layoutKey = '';                              // the wallpaper's layout, to know when it changed
    // The ephemeris, asked again only when the time has moved a quarter of a second (lib/skyMemo.ts): a good share of a phone's frame otherwise.
    private readonly astro = { earth: memoByTime(earthOrientation), sun: memoByTime(sunDirection), moon: memoByTime(moonState), skyRot: memoByTime(eqjToScene), gal: memoByTime(galacticToScene), planets: planetMemo() };
    private hl: { name: PlanetName; t0: number } | null = null;     // the planet the Menu asked to show, and when
    private wan: { key: string; rows: Wanderer[] } = { key: '', rows: [] };
    private observer: { lat: number; lon: number; place: Place };     // the pin: the URL's, or Paris, or the location asked for
    private locating: 'idle' | 'asking' | 'denied' = 'idle';
    private sky = { on: false, mix: 0 };                              // My Sky: wanted, and how far the move there has gone (0..1)
    private look: Look = { az: 180, alt: 25 };                        // where you look, easing towards lookTo
    private lookTo: Look = { az: 180, alt: 25 };
    private looked = false;                                           // the user has turned the view: a resize keeps it
    private readonly mine = new MySkyLayer();
    private skyFrame: MySkyFrame | null = null;                       // last frame's, for picking and the published geometry
    private skyRects: Rect[] = [];
    // System: wanted, how far the move has gone (0..1), its own tilt and turn (null: fitted), the planet whose sight line is drawn,
    // the view to go back to, and the pointer's angle round the Sun while the Earth is dragged.
    private system: { on: boolean; m: number; pitch: number | null; yaw: number | null; focus: PlanetName | null; back: FrameMode; angle: number } = { on: false, m: 0, pitch: null, yaw: null, focus: null, back: 'float', angle: 0 };
    private readonly orrery = new SystemLayer();
    private systemFrame: SystemFrame | null = null;
    private rate = 1;                                                 // model time per real time: about 1 at NOW
    private namesGone = false;                                        // the move into or out of System has faded the names out
    // The Instrument's dial: what the layer asked for, wanted or leaving, how far the move has gone (0..1), and what to give back.
    private stage: { spec: Stage; on: boolean; m: number; back: FrameMode; look: { to: Look; looked: boolean }; orrery: { yaw: number | null; pitch: number | null; focus: PlanetName | null; back: FrameMode } } | null = null;
    private stageLabels: StageLabels | null = null;
    private marks: { key: string; arc: Float32Array<ArrayBuffer>; ticks: Float32Array<ArrayBuffer> } | null = null;
    private readonly layer = new PlanetLayer();                       // the planets on the screen: the discs, their names, the published geometry
    private sunScreen = { x: -1e4, y: -1e4, glow: 0 };                // the Sun's glow on screen (CSS px): the planets' markers keep off it
    private fitKey = '';
    private fitWant: Framing | null = null;                     // the solver's answer for the last camera, reused until the camera moves
    private fit: { ppu: number; cy: number } | null = null;   // the Earth's size and place, eased so a solver step never shows
    private readonly cam: { pitch: number; blend: number; pitchTarget: number; blendTarget: number };
    private readonly texFade: Record<MapName, number> = { earthDay: 0, earthLights: 0, clouds: 0, moon: 0, milkyWay: 0 };
    private readonly loaded = new Set<MapName>();
    private starsLoaded = false;
    private faintLoaded = false;
    private faintFade = 0;                           // the decorative faint stars fade in when they arrive, after the ignition has begun
    private ready = false;
    private t0 = performance.now();
    private lost = false;
    private lostCount = 0;
    private disposed = false;
    private generation = 0;
    private bodiesAt = -Infinity;
    private scrub: ScrubState = initialScrub();
    private spin: SpinState | null = null;
    private camView: { view: View; moonR: number; ppu: number } | null = null;   // last frame's camera, for picking
    private intro: { state: 'wait' | 'play' | 'done'; start: number; skippedAt: number | null };
    private readonly detachInput: () => void;
    private readonly perf: PerfMonitor;
    private unmountPerf: (() => void) | null = null;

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
        // The wallpaper: no input, and it starts on its first view (the Instrument's route sets its stage over Float).
        const { wallpaper } = o.params;
        const start = wallpaper && o.wallpaper ? o.wallpaper.start(o.params.views) : o.params.frame;
        const first: FrameMode = start === 'instrument' ? 'float' : start;
        const pitch = o.params.pitchDeg ?? (first === 'dial' ? PITCH_DIAL_DEG : DEFAULT_PITCH_DEG);
        const blend = first === 'stand' ? 1 : 0;
        this.cam = { pitch, blend, pitchTarget: pitch, blendTarget: blend };
        this.swing = standSwingStart(standTargetDeg(o.params.standSide, pitch));
        this.observer = { lat: o.params.lat, lon: o.params.lon, place: o.params.pinned ? 'pin' : 'default' };
        if (first === 'mysky') this.sky = { on: true, mix: 1 };
        if (first === 'system') this.system = { ...this.system, on: true, m: 1, pitch: o.params.pitchDeg };
        this.labels = new Labels(o.host, this.labelDefs);
        const storage = (() => { try { return window.localStorage; } catch { return null; } })();
        this.storage = storage;
        this.settings = resolveSettings(o.params, readSettings(storage));
        this.ui = this.uiNow();
        const mode = this.sky.on || this.system.on || (o.params.intro === 'auto' && (o.params.capture || o.params.fixedMs !== null)) ? 'never' : o.params.intro;
        const play = shouldPlayIntro({ reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches, seenBefore: readIgnited(storage), mode });
        this.intro = { state: play ? 'wait' : 'done', start: 0, skippedAt: null };
        if (!wallpaper) for (const t of TOUCH_EVENTS) window.addEventListener(t, this.onTouch, { passive: true });
        this.keys = wallpaper ? { dir: () => 0, detach: () => {} }
            : attachKeys({ now: () => this.now(), togglePause: () => this.togglePause(), interact: () => this.interact(), look: key => this.keyTurn(key), timeKeys: () => !this.stage?.on });
        this.detachInput = wallpaper ? () => {} : attachInput(o.canvas, {
            pick: (x, y) => this.pick(x, y),
            grab: (x, y) => {
                if (!this.paused) this.scrub = grab(this.scrub);
                if (this.system.on) this.system.angle = this.orbitAngle(x, y);
            },
            scrub: (dx, dtMs, x, y) => {
                if (this.system.on) {                            // the Earth dragged along its orbit: once round is a year
                    const angle = this.orbitAngle(x, y);
                    this.moveTime(((((angle - this.system.angle) % 360 + 540) % 360 - 180) / 360) * YEAR_MS, dtMs);
                    this.system.angle = angle;
                    return;
                }
                if (this.sky.on) { this.moveTime(scrubSign(this.observer.lat) * pxToMs(dx, GROUND_PX * Math.min(this.cssW, this.cssH)), dtMs); return; }
                const sign = this.settings.mirror ? -1 : 1;   // the mirrored view turns the surface the other way on screen
                this.moveTime(sign * pxToMs(dx, this.camView?.ppu ?? 150), dtMs);
            },
            look: (dx, dy) => {
                if (this.system.on) {
                    this.system.yaw = (this.system.yaw ?? 0) - dx * 0.35;
                    this.system.pitch = clamp((this.system.pitch ?? 50) + dy * TILT_DEG_PER_PX, 20, PITCH_DIAL_DEG);
                    return;
                }
                this.look = this.lookTo = dragLook(this.lookTo, dx, dy, skyFov(this.cssW, this.cssH).focalPx);
                this.looked = true;
            },
            release: () => { if (!this.paused) this.scrub = release(this.scrub); },
            tilt: (dy) => { this.cam.pitchTarget = clamp(this.cam.pitchTarget + dy * TILT_DEG_PER_PX, PITCH_MIN_DEG, PITCH_DIAL_DEG); },
            tap: (x, y) => this.tap(x, y),
            reset: () => { if (this.system.on) this.system.pitch = this.system.yaw = null; else if (this.sky.on) { this.lookTo = defaultLook(this.observer.lat, this.cssW, this.cssH); this.looked = false; } else this.setFrame('float'); },
            interact: () => this.interact(),
        });
        this.perf = new PerfMonitor({ tier: this.tier.tier, renderer: ctx.caps.renderer, dpr: window.devicePixelRatio || 1, canvasDpr: 1 }, wallpaper ? WALLPAPER_FRAME_MS : 0);
        if (o.params.perf) this.unmountPerf = this.perf.mount(o.host);
        this.initScene();
        this.unwatch = watchContext(o.canvas, () => this.onLost(), () => this.onRestored());
        o.canvas.dataset.glTier = this.tier.tier;
        o.canvas.dataset.glRenderer = ctx.caps.renderer;
    }

    private initScene(): void {
        this.scene = new Scene(this.ctx, this.tier);
        this.loaded.clear();
        this.starsLoaded = false;
        this.faintLoaded = false;
        this.faintFade = 0;
        for (const k of MAP_NAMES) this.texFade[k] = 0;
        this.generation++;
        if (this.cssW > 1) this.applySize();
        void this.loadAssets(this.generation);
    }

    private async loadAssets(gen: number): Promise<void> {
        const manifest = await fetchManifest(this.tier.textureSet);
        if (!manifest || gen !== this.generation || this.disposed) return;
        const live = () => gen === this.generation && !this.disposed;
        const loadMap = (name: MapName): Promise<void> => {
            const m = manifest.maps[name];
            return fetchBitmap(m.file).then(async bmp => {
                await new Promise<void>(r => requestAnimationFrame(() => r())); // spread the uploads over frames
                if (!live() || this.lost) { bmp.close(); return; }
                const tex = texFromBitmap(this.ctx.gl, bmp, { kind: m.channels === 1 ? 'grey' : 'srgb', maxAniso: Math.min(8, this.ctx.caps.maxAniso) });
                bmp.close();
                this.scene.setTexture(name, tex);
                this.loaded.add(name);
            }).catch(e => console.warn(`${name}:`, e));
        };
        const loadStars = (): Promise<void> => fetchStars(manifest.stars.file).then(s => {
            if (!live()) return;
            this.scene.setStars(s.data, s.count);
            this.starsLoaded = true;
        }).catch(e => console.warn('stars:', e));
        const loadFaint = (): Promise<void> => (manifest.faintStars && this.o.params.faint ? fetchStars(manifest.faintStars.file).then(s => {
            if (!live()) return;
            this.scene.setFaintStars(s.data, s.count);
            this.faintLoaded = true;
        }).catch(() => undefined) : Promise.resolve());
        // The ignition needs the Earth and the catalogue stars: that is what its first lit frame draws. The rest is asked
        // for once those are in, so on a slow link it does not take bandwidth from the part that decides when the sky
        // comes on; each piece fades in as it arrives (the maps with texFade, the faint stars with faintFade).
        await Promise.all([loadMap('earthDay'), loadStars()]);
        if (!live()) return;
        for (const name of MAP_NAMES) if (name !== 'earthDay') void loadMap(name);
        void loadFaint();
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
        reenableExtensions(this.ctx.gl);
        try {
            this.initScene();
        } catch (e) {
            console.warn('GPU scene could not be rebuilt after a context loss:', e);
            this.o.onFallback('context-restore-failed');
        }
    }

    isReady(): boolean { return this.ready; }

    // Any input skips the ignition (it sprints to its end rather than cutting); before it starts, it cancels it.
    private interact(): void {
        if (this.intro.state === 'wait') this.intro.state = 'done';
        else if (this.intro.state === 'play' && this.intro.skippedAt === null) this.intro.skippedAt = performance.now() - this.intro.start;
    }

    reveal(): void {
        this.revealed = true;
        this.nameCanvases(true);
        if (this.intro.state === 'wait') this.intro = { state: 'play', start: performance.now(), skippedAt: null };
    }

    // The GPU canvas is the picture now, so it gets the accessible name and the Canvas 2D one steps back.
    private nameCanvases(gpu: boolean): void {
        const c = this.o.canvas;
        const two = this.o.host.querySelector('canvas[role="img"]:not([data-sky="gl"])');
        if (gpu) {
            c.setAttribute('role', 'img');
            c.setAttribute('aria-label', this.stage?.on ? STAGE_ARIA : this.system.on ? SYSTEM_ARIA : this.sky.on ? SKY_ARIA : EARTH_ARIA);
            c.removeAttribute('aria-hidden');
            two?.setAttribute('aria-hidden', 'true');
        } else {
            c.setAttribute('aria-hidden', 'true');
            c.removeAttribute('role');
            c.removeAttribute('aria-label');
            two?.removeAttribute('aria-hidden');
        }
    }

    // The time controls, once a frame: the arrow keys, the pause, the snap back. Returns the offset that, added to the
    // model clock, is the instant to show. A drag lets go and eases back; the keys and the pause hold until N.
    step(dtMs: number, modelMs: number): number {
        if (dtMs > 0 && this.lastModelMs > 0) this.rate = Math.abs(modelMs - this.lastModelMs) / dtMs;
        this.lastModelMs = modelMs;
        const dir = this.keys.dir();
        if (this.stage?.on) return 0;
        if (dir !== 0 || this.keyHold.dir !== 0) {
            const r = stepKeyHold(this.keyHold, dir, dtMs);
            this.keyHold = r.hold;
            if (r.dMs !== 0) this.moveTime(r.dMs * (this.system.on ? SYSTEM_KEY_X : 1), dtMs);
        }
        if (this.paused) return this.paused.ms - modelMs;
        if (!this.scrub.dragging) this.scrub = stepScrub(this.scrub, Math.min(dtMs, 1000));
        return this.scrub.offsetMs;
    }

    // Turn time by dMs: the held instant when paused, else the scrub offset (clamped, and held while dragging).
    private moveTime(dMs: number, dtMs: number): void {
        if (this.paused) this.paused.ms += dMs;
        else this.scrub = dragBy(this.scrub, dMs, dtMs, this.scrubLimit());
    }

    private scrubLimit(): number { return this.system.on ? SYSTEM_SCRUB_MS : SCRUB.maxMs; }

    isScrubbed(): boolean { return isScrubbed(this.scrub); }

    isPaused(): boolean { return this.paused !== null; }

    now(): void {
        if (this.paused) {                                  // leave the pause at the held instant and ease from there
            const off = Math.max(-this.scrubLimit(), Math.min(this.scrubLimit(), this.paused.ms - this.lastModelMs));
            this.scrub = { offsetMs: off, velMsPerS: 0, dragging: false };
            this.paused = null;
        } else {
            this.scrub = release({ ...this.scrub, velMsPerS: 0 });
        }
        this.keyHold = idleKeyHold;
        this.syncUi();
    }

    togglePause(): void {
        if (this.paused) { this.now(); return; }
        this.paused = { ms: this.lastMs };
        this.syncUi();
    }

    private pick(x: number, y: number): 'scrub' | 'tilt' | 'look' {
        if (this.system.on) {
            const e = this.systemFrame?.earth;
            return e && Math.hypot(x - e.x, y - e.y) <= Math.max(24, e.r + 10) ? 'scrub' : 'look';
        }
        const f = this.skyFrame;
        if (this.sky.on) return f && onGround(f.view, x, y, f.horizon.up, this.cssW, this.cssH) ? 'scrub' : 'look';
        return this.camView ? pickTarget(this.camView.view, x, y, this.cssW, this.cssH, this.camView.moonR) : 'tilt';
    }

    // Where the pointer is on the ecliptic plane, as an angle round the Sun (degrees).
    private orbitAngle(x: number, y: number): number {
        const v = this.systemFrame?.view;
        if (!v) return 0;
        const d = pixelRay(v, x, y, this.cssW, this.cssH), t = -v.eye[2] / d[2];
        return (Math.atan2(v.eye[1] + t * d[1], v.eye[0] + t * d[0]) * 180) / Math.PI;
    }

    // A tap: on the Sun in an Earth view it goes to System; there, the nearest body wins: the Earth takes you back, a planet draws
    // or drops its sight line (a planet near opposition stands right by the Earth). true when the tap was used.
    private tap(x: number, y: number): boolean {
        const near = (p: { x: number; y: number }, r: number) => Math.hypot(x - p.x, y - p.y) <= r;
        if (this.system.on) {
            const f = this.systemFrame;
            if (!f || this.system.m < 1) return false;
            const far = (p: { x: number; y: number }) => Math.hypot(x - p.x, y - p.y);
            const p = f.spots.filter(q => near(q, 22)).sort((a, b) => far(a) - far(b))[0];
            if (near(f.earth, Math.max(24, f.earth.r + 10)) && !(p && far(p) < far(f.earth))) { this.setFrame(this.system.back); return true; }
            if (p) this.system.focus = this.system.focus === p.name ? null : p.name;
            return p !== undefined;
        }
        const sun = this.sky.on ? (this.skyFrame?.sun.v ? this.skyFrame.sun : null) : this.sunScreen;
        if (!sun || !near(sun, 28)) return false;
        this.setFrame('system');
        return true;
    }

    private setSystem(on: boolean): void {
        if (on === this.system.on) return;
        if (on) {
            this.system.back = this.sky.on ? 'mysky' : this.earthFrame();
            if (this.system.m === 0) {                       // from the Dial it opens top-down (the Dial looks down the Earth's axis, not ours)
                this.system.yaw = null;
                this.system.pitch = this.system.back === 'dial' ? PITCH_DIAL_DEG : null;
            }
        } else this.system.focus = null;
        this.system.on = on;
        if (this.revealed) this.nameCanvases(true);
        this.syncUi();
    }

    private earthFrame(): FrameMode {
        return this.cam.pitchTarget >= 80 ? 'dial' : this.cam.blendTarget >= 0.5 ? 'stand' : 'float';
    }

    private keyTurn(key: LookKey): boolean {
        if (!this.sky.on) return false;
        this.lookTo = keyLook(this.lookTo, key);
        this.looked = true;
        return true;
    }

    private firstLook(): void {
        this.look = this.lookTo = defaultLook(this.observer.lat, this.cssW, this.cssH);
        this.looked = false;
    }

    private setSky(on: boolean): void {
        if (on === this.sky.on) return;
        this.sky.on = on;
        if (on && this.sky.mix === 0) this.firstLook();
        if (this.revealed) this.nameCanvases(true);
        this.syncUi();
    }

    locate(): void {
        if (this.locating === 'asking') return;
        const geo = navigator.geolocation;
        this.locating = geo ? 'asking' : 'denied';
        this.syncUi();
        geo?.getCurrentPosition(pos => {
            if (this.disposed) return;
            this.observer = { lat: pos.coords.latitude, lon: pos.coords.longitude, place: 'mine' };
            this.locating = 'idle';
            this.lookTo = defaultLook(this.observer.lat, this.cssW, this.cssH);
            this.looked = false;
            this.syncUi();
        }, () => {
            if (this.disposed) return;
            this.locating = 'denied';                       // the pin stays where it was
            this.syncUi();
        }, { timeout: 15000, maximumAge: 600000 });
    }

    frame(): FrameMode {
        return this.system.on ? 'system' : this.sky.on ? 'mysky' : this.earthFrame();
    }

    // The Instrument's dial: remember the view, then hold the sky now, from above, on the layer's ring; null gives it back.
    setStage(spec: Stage | null): void {
        const held = this.stage;
        if (spec === null) {
            if (!held?.on) return;
            held.on = false;
            if (held.back === 'system' || held.back === 'mysky') {
                this.setFrame(held.back);
                if (held.back === 'mysky') { this.look = this.lookTo = held.look.to; this.looked = held.look.looked; }
                else Object.assign(this.system, held.orrery);
            }
            if (this.revealed) this.nameCanvases(true);
            return;
        }
        if (held?.on) { held.spec = spec; return; }
        if (!this.revealed) this.intro = { state: 'done', start: 0, skippedAt: null };     // a direct load: no ignition, no title card
        this.paused = null; this.scrub = initialScrub(); this.hl = null;                   // the stage shows now
        const back = held?.back ?? this.frame();
        const look = held?.look ?? { to: this.lookTo, looked: this.looked };
        const orrery = held?.orrery ?? { yaw: this.system.yaw, pitch: this.system.pitch, focus: this.system.focus, back: this.system.back };
        const fromSky = this.sky.mix > 0;
        this.setSystem(false);
        this.setSky(false);
        if (!this.revealed) { this.sky.mix = 0; this.system.m = 0; }     // nor a way out of another view to watch (?frame=)
        // Before the first picture it is simply there; from My Sky the switch happens in the dark of that view's own dip.
        this.stage = { spec, on: true, m: !this.revealed || fromSky ? 1 : held?.m ?? 0, back, look, orrery };
        if (this.revealed) this.nameCanvases(true);
        this.syncUi();
    }

    private stepStage(dtMs: number, reduced: boolean): void {
        const st = this.stage;
        if (!st) return;
        const goal = st.on ? 1 : 0;
        if (this.sky.on && !st.on) { if (this.sky.mix >= 0.5) st.m = 0; }                 // back to My Sky: hold the stage until the dark
        else if (st.m !== goal) st.m = reduced ? goal : clamp(st.m + (goal > st.m ? 1 : -1) * Math.min(dtMs, 50) / STAGE_MS, 0, 1);
        if (!st.on && st.m === 0) { this.stage = null; this.stageLabels?.hide(); }
    }

    // What the hairlines, bodies and names do on the stage, all of it blended in by how far the move has gone (m, eased).
    private stageFocus(m: number): { ring: number; moon: number; arc: number; ticks: number; names: number; moonName: number } {
        const f = this.stage?.spec.focus ?? null;
        const to = (kept: boolean, dim: number) => 1 + ((kept ? 1 : dim) - 1) * m;
        return {
            ring: to(f === null || f === 'aeon' || f === 'epoch', f === 'alpha' ? 0.6 : 0.3),
            moon: to(f === null || f === 'lambda', 0.3),
            arc: to(f === null || f === 'alpha', 0.25),
            ticks: to(f === null || f === 'alpha' || f === 'aeon' || f === 'epoch', 0.3),
            names: to(f === null || f === 'aeon' || f === 'epoch', f === 'alpha' ? 0.7 : 0.35),
            moonName: to(f === null || f === 'lambda', 0.35),
        };
    }

    // The arc and ticks for this instant: built again only when α, or the meridian when ρ is focused, has moved.
    private stageLines(earth: Mat3): { arc: Float32Array<ArrayBuffer>; ticks: Float32Array<ArrayBuffer> } {
        const spec = this.stage!.spec;
        let meridian: number | null = null;
        if (spec.focus === 'rho') {
            const p = mat3Apply(earth, geoToEarthFixed(spec.pin?.lat ?? this.observer.lat, spec.pin?.lon ?? this.observer.lon));
            meridian = norm360((Math.atan2(p[1], p[0]) * 180) / Math.PI);
        }
        const key = `${spec.arc?.toFixed(3)}|${meridian?.toFixed(1)}`;
        if (this.marks?.key !== key) this.marks = { key, ...stageMarks(spec.arc, meridian) };
        return this.marks;
    }

    // VE SS AE WS just inside the ring and, by the Sun, how far the calendar is from it. In the Null Interval the ring
    // reads NULL, with the time left to the equinox under the Earth.
    private drawStageLabels(s: SceneState, sunLon: number, opacity: number): void {
        if (!this.stage || !s.stage) return;
        const R = s.ringRadius, o = project(s.vp, [0, 0, 0], this.cssW, this.cssH);
        const spot = (lon: number, inset: (ring: number) => number) => {           // a point that far inside the ring, CSS px
            const a = (lon * Math.PI) / 180, p = project(s.vp, [R * Math.cos(a), R * Math.sin(a), 0], this.cssW, this.cssH);
            const len = Math.hypot(p.x - o.x, p.y - o.y) || 1, d = inset(len);
            return { x: p.x - ((p.x - o.x) / len) * d, y: p.y - ((p.y - o.y) / len) * d };
        };
        const { arc, countdown } = this.stage.spec, gap = gapDeg(arc, sunLon);
        const mark = (r: number) => 0.09 * r;                                       // as the flat dial has them
        const items: StageLabel[] = ['VE', 'SS', 'AE', 'WS'].map((text, i) => ({ text, ...spot(i * 90, mark), kind: 'mark' }));
        if (gap !== null && Math.abs(gap) >= 0.05) items.push({ text: `${gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(1)}°`, ...spot(sunLon + gap / 2, r => Math.max(0.2 * r, mark(r) + 24)), kind: 'gap' });
        if (arc === null && countdown !== null) {
            const top = spot(0, r => Math.max(0.3 * r, mark(r) + 22)), ringPx = Math.hypot(spot(0, () => 0).x - o.x, spot(0, () => 0).y - o.y);
            items.push({ text: 'NULL', ...top, kind: 'null' });
            items.push({ text: ringPx < 110 ? countdown : `alignment pending, ${countdown}`, ...spot(180, r => Math.max(0.3 * r, mark(r) + 22)), kind: 'countdown' });
        }
        (this.stageLabels ??= new StageLabels(this.o.host)).update(items, opacity * s.stage.arcGain);
    }

    setFrame(f: FrameMode): void {
        this.setSystem(f === 'system');
        this.setSky(f === 'mysky');
        if (f === 'mysky' || f === 'system') return;
        const rest = this.o.params.pitchDeg ?? DEFAULT_PITCH_DEG;
        if (f === 'dial') { this.cam.pitchTarget = PITCH_DIAL_DEG; return; }
        this.cam.blendTarget = f === 'stand' ? 1 : 0;
        if (this.cam.pitchTarget >= 75 || f === 'float') this.cam.pitchTarget = Math.min(rest, 75);
    }

    readonly getUi = (): GlUiState => this.ui;

    private uiNow(): GlUiState {
        return { ...this.settings, paused: this.paused !== null, away: this.system.on ? 'system' : this.sky.on ? 'mysky' : null, place: this.observer.place, locating: this.locating };
    }

    private syncUi(): void {
        this.ui = this.uiNow();
        for (const l of this.listeners) l();
    }

    setSetting<K extends keyof GlSettings>(key: K, value: GlSettings[K]): void {
        if (this.settings[key] === value) return;
        this.settings = { ...this.settings, [key]: value };
        rememberSetting(this.storage, key, value);
        this.syncUi();
    }

    readonly subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    // The same array for as long as the instant on screen is in the same second, so the Menu can read it as a store.
    wanderers(): Wanderer[] {
        const ms = this.lastMs || Date.now(), key = `${Math.floor(ms / 1000)}|${this.sky.on ? `${this.observer.lat},${this.observer.lon}` : ''}`;
        if (key !== this.wan.key) this.wan = { key, rows: wanderersAt(new Date(ms)).map(w => this.withBelow(w)) };
        return this.wan.rows;
    }

    // My Sky: a planet under the horizon says so, and when it comes up.
    private withBelow(w: Wanderer): Wanderer {
        const f = this.sky.on ? this.skyFrame : null;
        const p = f?.planets.find(q => q.name === w.name);
        if (!f || !p?.behindEarth) return w;
        const where = altAz(f.horizon, normalize(p.pos));
        return { ...w, below: `below the horizon · ${riseText(riseInMs(where, this.observer.lat))}` };
    }

    highlight(name: PlanetName): void {
        if (this.system.on) this.system.focus = name;              // System keeps the sight line until another is chosen or it is tapped off
        else this.hl = { name, t0: performance.now() };
    }

    resize(width: number, height: number, dpr: number): void {
        const w = Math.max(1, width), h = Math.max(1, height);
        let sized = w !== this.cssW || h !== this.cssH;
        if (this.o.wallpaper) {                              // its own layout: the screen's margins may change with the size, or without it
            const layout = this.o.wallpaper.layout(w, h, this.o.params.safe), key = JSON.stringify(layout);
            if (key !== this.layoutKey) { this.layoutKey = key; setWallpaperOverlay(layout); this.labels.placeNote(layout.note); sized = true; }
        }
        if (sized) { this.heading = null; this.fit = null; this.fitKey = ''; this.rects = overlayRects(w, h); this.skyRects = [...this.rects, mySkyNoteRect(w, h)]; }   // the heading depends on the layout
        this.cssW = w;
        this.cssH = h;
        this.dpr = dpr;
        if (sized && !this.looked) this.firstLook();
        this.applySize();
    }

    private applySize(): void {
        const top = Math.min(this.dpr, this.tier.maxDpr);
        const d = this.o.params.wallpaper ? budgetRatio(this.cssW, this.cssH, top) : top;      // 4K, 5K and ultrawide stay cheap
        const c = this.o.canvas;
        c.width = Math.max(1, Math.round(this.cssW * d));
        c.height = Math.max(1, Math.round(this.cssH * d));
        if (!this.lost) {
            this.scene.resize(c.width, c.height, this.renderScale);
            this.perf.setDpr(this.dpr, d);
            this.perf.scale = this.renderScale;
            this.perf.renderW = this.scene.renderSize.w;
            this.perf.renderH = this.scene.renderSize.h;
        }
    }

    // The Earth as drawn: MONTH and YEAR hold its spin still.
    // A wallpaper runs for days, and a shader's float loses the twinkle's fine steps: its seconds start again each hour.
    private shaderSec(tSec: number): number { return this.o.params.wallpaper ? tSec % 3600 : tSec; }

    private orientation(frame: GlFrame): EarthOrientation {
        const natural = this.astro.earth(frame.date);
        this.spin = stepSpin(this.spin ?? initialSpin(natural.gastDeg), natural.gastDeg, frame.frozen, frame.dtMs, frame.reduced);
        return this.spin.shown === natural.gastDeg ? natural : earthOrientation(frame.date, this.spin.shown);
    }

    private highlighted(frame: GlFrame): { name: PlanetName; level: number } | null {
        const age = this.hl ? performance.now() - this.hl.t0 : 0;
        if (this.hl && age >= HIGHLIGHT_MS) this.hl = null;
        return this.hl ? { name: this.hl.name, level: highlightLevel(age, frame.reduced) } : null;
    }

    private buildState(frame: GlFrame, ig: { parts: IntroParts; t: number } | null): SceneState {
        const w = this.cssW, h = this.cssH;
        const eo = this.orientation(frame);
        const sunDir = this.astro.sun(frame.date);
        const moon = this.astro.moon(frame.date);
        const parts = ig?.parts ?? ALL_ON;
        let moonDir: Vec3 = moon.dir;
        if (parts.moon < 1) {                                      // ignition: the Moon slides along its ring from the Sun's longitude
            const moonLon = (Math.atan2(moon.dir[1], moon.dir[0]) * 180) / Math.PI;
            const turn = ((((frame.sky.sunLon - moonLon + 540) % 360) - 180) * (1 - parts.moon) * Math.PI) / 180;
            const c = Math.cos(turn), sn = Math.sin(turn);
            moonDir = [moon.dir[0] * c - moon.dir[1] * sn, moon.dir[0] * sn + moon.dir[1] * c, moon.dir[2]];
        }
        const sceneToGal = mat3Transpose(this.astro.gal(frame.date));
        if (this.heading === null || this.headingMirror !== this.settings.mirror) {   // a switch of the Earth keeps the heading unless the Sun would land on the text
            this.heading = chooseFloatYaw({ sunLonDeg: frame.sky.sunLon, w, h, elevDeg: this.cam.pitchTarget, sceneToGal, mirror: this.settings.mirror, keepYawDeg: this.heading?.yawDeg });
            this.headingMirror = this.settings.mirror;
        }

        const st = this.stage, sm = st ? smoother(st.m) : 0;     // the Instrument's dial
        const swing = sway(frame.tSec, frame.reduced);
        const calm = (1 - dialWeight(this.cam.pitch)) * (1 - sm); // the Dial is a flat face, and so is the stage: they do not breathe
        const pitch = clamp(this.cam.pitch + swing.pitchDeg * calm, PITCH_MIN_DEG, PITCH_DIAL_DEG);
        const poseIn = {
            yawSwayDeg: swing.yawDeg * calm,
            frameBlend: this.cam.blend,
            floatYawDeg: this.heading.yawDeg,
            earth: eo.matrix,
            userLonDeg: this.observer.lon,
            standOffsetDeg: this.swing.value,
        };
        const pose = stagePose(cameraPose({ ...poseIn, pitchDeg: pitch }), sm);
        // One Earth size in every pose: the framing is the Float one for this tilt, fitted for the top of the sway (so it
        // neither zooms with the breathing nor pumps as Stand's Earth-fixed camera tips the ring through the day).
        // Where the ring, tilted and rolled, then reaches the screen edge or the text, the hairline fades there
        // instead (skyMask.ts); labels hide and the Sun glow dims in the same places.
        const fitPitch = clamp(this.cam.pitch + SWAY_PITCH_DEG * calm, PITCH_MIN_DEG, PITCH_DIAL_DEG);
        const key = `${w}x${h}@${fitPitch.toFixed(1)}`;
        if (key !== this.fitKey || this.fitWant === null) { this.fitKey = key; this.fitWant = framingSmooth(w, h, fitPitch); }
        const want = this.fitWant;
        if (this.fit === null || frame.reduced) this.fit = { ppu: want.ppu, cy: want.cy };
        else {
            const ease = 1 - Math.exp(-Math.min(frame.dtMs, 100) / 1000 / 0.15);
            this.fit.ppu += (want.ppu - this.fit.ppu) * ease;
            this.fit.cy += (want.cy - this.fit.cy) * ease;
        }
        const fitted = framingAt(w, h, fitPitch, this.fit.ppu, this.fit.cy);
        const f = st ? stageFraming(fitted, st.spec.ring, w, h, sm) : fitted;
        const view = buildView(f, pose, w, h, this.settings.mirror);
        const rects = st?.on ? st.spec.rects : this.rects;
        const R = f.ringRadius;
        const sunPos: Vec3 = [sunDir[0] * R, sunDir[1] * R, sunDir[2] * R];
        const moonPos: Vec3 = [moonDir[0] * f.moonRingRadius, moonDir[1] * f.moonRingRadius, moonDir[2] * f.moonRingRadius];
        this.camView = { view, moonR: f.moonRingRadius, ppu: f.ppu };

        // The Sun passes in front of the text in some frames (Stand, at the user's noon): its glow gives way.
        const sun = project(view.vp, sunPos, w, h);
        this.sunDim = glareDim(distanceToRects(sun.x, sun.y, rects), SUN_GLOW * f.ppu);
        this.sunScreen = { x: sun.x, y: sun.y, glow: SUN_GLOW * f.ppu };

        // The wanderers: on the ring at their true longitude, projected like the Sun. A highlight from the Menu runs its few seconds here.
        const earthAt = project(view.vp, [0, 0, 0], w, h);
        this.layer.update(this.astro.planets(frame.date), {
            vp: view.vp, eye: view.eye, dist: view.dist, R, w, h, rects,
            earth: { x: earthAt.x, y: earthAt.y, r: (h / 2) / (view.dist * Math.tan((view.fovYDeg * Math.PI) / 360)) },
            sun: { x: sun.x, y: sun.y, glow: SUN_GLOW * f.ppu },
            reveal: parts.ring,
            highlight: this.highlighted(frame),
        });

        return {
            ...view,
            cssW: w, cssH: h, cx: f.cx, cy: f.cy, rz: f.rz,
            sunDir, sunPos, earthRot: eo.matrix,
            youEF: st?.on && st.spec.pin ? geoToEarthFixed(st.spec.pin.lat, st.spec.pin.lon) : geoToEarthFixed(this.observer.lat, this.observer.lon),
            moonPos, moonRot: moon.matrix, moonRadius: MOON_EARTH_RATIO, earthshine: moon.earthshine,
            skyRot: this.astro.skyRot(frame.date), sceneToGal,
            ringRadius: R, moonRingRadius: f.moonRingRadius, sunLon: frame.sky.sunLon, sunSector: sm >= 0.5 ? [0, 0] : sectorAt(frame.sky.sunLon),   // on the stage the calendar arc is the only bright stretch of ring
            planets: sm >= 1 ? [] : sm > 0 ? this.layer.draws.map(d => ({ ...d, gain: d.gain * (1 - sm) })) : this.layer.draws,
            timeSec: frame.reduced ? 0 : this.shaderSec(frame.tSec), cloudSpin: frame.reduced ? 0 : frame.tSec * 1.5e-4,
            twinkle: !frame.reduced,
            fx: { sun: this.sunDim * parts.sun, ring: parts.ring, moon: parts.moon, stars: parts.stars, milkyWay: parts.milkyWay, earth: parts.earth, lights: parts.lights, atmosphere: parts.atmosphere },
            texFade: { ...this.texFade },
            faintFade: this.faintFade,
            grid: this.o.params.grid,
            rects,
            ppu: f.ppu,
            sunHalf: 1, horizon: null, system: null, dim: 1, zoom: [0.5, 0.5, 1],
            stage: st && sm > 0 ? (({ ring, moon, arc, ticks }) => ({ lines: this.stageLines(eo.matrix), m: st.m, ringGain: ring, moonGain: moon, arcGain: arc, tickGain: ticks }))(this.stageFocus(sm)) : null,
        };
    }

    // My Sky: the same sky, from the pin looking out.
    private buildSky(frame: GlFrame): SceneState {
        const w = this.cssW, h = this.cssH;
        const eo = this.orientation(frame);
        const sunDir = this.astro.sun(frame.date), moon = this.astro.moon(frame.date);
        this.look = easeLook(this.look, this.lookTo, frame.reduced ? 1 : 1 - Math.exp(-Math.min(frame.dtMs, 100) / 120));
        const rise = ease(this.sky.mix * 2 - 1);                       // coming in, the view lifts from the horizon
        const f = this.mine.frame({
            w, h, rects: this.skyRects, earth: eo.matrix, lat: this.observer.lat, lon: this.observer.lon,
            look: { az: this.look.az, alt: this.look.alt * rise }, sunDir, moon, planets: this.astro.planets(frame.date),
            elong: frame.sky.elong, names: this.labelDefs, highlight: this.highlighted(frame),
        });
        this.skyFrame = f;
        this.sunDim = f.sun.dim;
        return {
            ...f.view,
            cssW: w, cssH: h, cx: w / 2, cy: h / 2, rz: 0.6 * Math.max(w, h),
            sunDir, sunPos: f.sun.pos, earthRot: eo.matrix, youEF: [0, 0, 1],      // no Earth here: no pin on it
            moonPos: f.moon.pos, moonRot: moon.matrix, moonRadius: f.moon.radius, earthshine: moon.earthshine,
            skyRot: this.astro.skyRot(frame.date), sceneToGal: mat3Transpose(this.astro.gal(frame.date)),
            ringRadius: SKY_RADIUS, moonRingRadius: 0, sunLon: frame.sky.sunLon, sunSector: sectorAt(frame.sky.sunLon),
            planets: f.draws,
            timeSec: frame.reduced ? 0 : this.shaderSec(frame.tSec), cloudSpin: 0, twinkle: !frame.reduced,
            fx: { sun: f.sun.dim, ring: 1, moon: 1, stars: f.light.stars, milkyWay: 0.95 * f.light.milkyWay, earth: 0, lights: 0, atmosphere: 0 },
            texFade: { ...this.texFade },
            faintFade: this.faintFade,
            grid: false,
            rects: this.skyRects,
            ppu: 0,
            sunHalf: f.sun.half, horizon: { zenith: f.horizon.up, day: f.light.day, dusk: f.light.dusk, tick: SKY_TICK, moonHalf: f.moon.half },
            system: null, dim: 1, zoom: [0.5, 0.5, 1],
        };
    }

    // System, or on the way there or back: the Earth view's state with its bodies and camera moved towards the Sun's side.
    private buildSystem(a: SceneState, frame: GlFrame, m: number): SceneState {
        const f = this.orrery.frame({
            w: this.cssW, h: this.cssH, a, m, date: frame.date, pitchDeg: this.system.pitch, yawDeg: this.system.yaw,
            moonDir: this.astro.moon(frame.date).dir, planets: this.astro.planets(frame.date), globe: this.layer.frames, focus: this.system.focus, rects: this.skyRects,
        });
        this.system.pitch ??= f.pitchDeg;
        this.system.yaw ??= f.yawDeg;
        this.systemFrame = f;
        return {
            ...a, ...f.view, cx: f.cx, cy: f.cy, rz: f.rz,
            sunPos: f.sunPos, sunHalf: f.sunHalf, moonPos: f.moonPos, moonRadius: f.moonRadius, earthshine: a.earthshine * (1 - m),
            planets: f.draws, rects: this.skyRects, ppu: f.ppu, fx: { ...a.fx, sun: a.fx.sun + (1 - a.fx.sun) * m },
            system: { earthAt: f.earthAt, earthK: f.earthK, m, orbits: this.orrery.orbits, ready: this.orrery.ready, lines: f.lines, lineCount: f.lineCount },
        };
    }

    // Towards the pin on the Earth side of the move: the pin where it faces the camera, else the Earth's middle.
    private zoomAt(s: SceneState): Vec3 {
        const pin = mat3Apply(s.earthRot, s.youEF);
        const seen = pin[0] * s.eye[0] + pin[1] * s.eye[1] + pin[2] * s.eye[2] > 1;
        const p = project(s.vp, s.system ? s.system.earthAt : seen ? pin : [0, 0, 0], this.cssW, this.cssH);
        const e = Math.min(1, this.sky.mix * 2);
        return [p.x / this.cssW, 1 - p.y / this.cssH, 1 + 0.9 * e * e];
    }

    // The ignition: where the first-visit intro is, as progress of each part. null when it is not playing.
    private introNow(now: number): { parts: IntroParts; t: number } | null {
        if (this.intro.state === 'wait') return { parts: introParts(0), t: 0 };
        if (this.intro.state !== 'play') return null;
        const t = introClock(now - this.intro.start, this.intro.skippedAt);
        if (t >= INTRO_MS) {
            this.intro.state = 'done';
            try { markIgnited(window.localStorage); } catch { /* storage blocked: the intro does not replay anyway */ }
            return null;
        }
        return { parts: introParts(t), t };
    }

    // Where the Earth and the Moon are on screen and how big (CSS px), for the Moon's label and the published geometry.
    private bodyScreen(s: SceneState): { earth: { x: number; y: number; r: number }; moon: { x: number; y: number; r: number; hidden: boolean } } {
        const ppu = (d: number) => (this.cssH / 2) / (d * Math.tan((s.fovYDeg * Math.PI) / 360));
        const e = project(s.vp, [0, 0, 0], this.cssW, this.cssH), m = project(s.vp, s.moonPos, this.cssW, this.cssH);
        const dm = Math.hypot(s.eye[0] - s.moonPos[0], s.eye[1] - s.moonPos[1], s.eye[2] - s.moonPos[2]);
        const er = ppu(s.dist), mr = ppu(dm) * s.moonRadius;
        const hidden = dm > s.dist && Math.hypot(m.x - e.x, m.y - e.y) < er + mr * 0.2;   // behind the Earth, and the Earth covers it
        return { earth: { x: e.x, y: e.y, r: er }, moon: { x: m.x, y: m.y, r: mr, hidden } };
    }

    // Geometry published on the canvas for tests, captures and the overlap check (scripts/capture/overlap.mjs):
    // body positions in CSS px, the view-projection and ring radii (so a script can project the ring itself),
    // where every label box is and which ones are drawn, and the Sun glow disc.
    private publishBodies(s: SceneState): void {
        const now = performance.now();
        if (now - this.bodiesAt < (this.o.params.capture ? 100 : 400)) return;   // captures read it fast; a normal session barely at all
        this.bodiesAt = now;
        const f = s.horizon && this.skyFrame, o = s.system && this.systemFrame;
        this.o.canvas.dataset.glBodies = JSON.stringify({
            w: this.cssW, h: this.cssH, t: this.lastMs,       // t: the instant on screen, epoch ms
            vp: Array.from(s.vp, r5),
            rects: s.rects,
            ...(this.o.params.wallpaper ? { frame: this.frame() } : {}),      // which view, for the checks
            ringVis: this.scene.ringVisibility().ring,
            labels: this.labels.boxes().map(l => ({ n: l.name, x: r1(l.cx), y: r1(l.cy), w: r1(l.w), h: r1(l.h), v: l.visible ? 1 : 0, ...(l.o !== undefined ? { o: r2(l.o) } : {}) })),   // o: the opacity drawn, for the planets' names
            ...(f ? this.skyBodies(f) : o ? this.systemBodies(s, o) : this.earthBodies(s)),
            ...(this.stage ? { stage: { on: this.stage.on ? 1 : 0, m: r2(this.stage.m), arc: this.stage.spec.arc, focus: this.stage.spec.focus, marks: this.stageLabels?.boxes() ?? [] } } : {}),
        });
    }

    // System: where everything is, the sight line, and (for captures) the orbits as screen polylines.
    private systemBodies(s: SceneState, f: SystemFrame) {
        const at = (p: Spot) => ({ x: r1(p.x), y: r1(p.y), r: r1(p.r) });
        const onScreen = (x: number, y: number, z: number) => { const q = project(s.vp, [x * s.ringRadius, y * s.ringRadius, z * s.ringRadius], this.cssW, this.cssH); return [r1(q.x), r1(q.y)]; };
        const orbit = (k: number) => Array.from({ length: this.orrery.orbits.length / ORBIT_BODIES.length / RING_FLOATS }, (_, i) => {
            const o = (k * (this.orrery.orbits.length / ORBIT_BODIES.length)) + i * RING_FLOATS;
            return onScreen(this.orrery.orbits[o], this.orrery.orbits[o + 1], this.orrery.orbits[o + 2]);
        });
        return {
            view: 'system', m: r2(this.system.m), pitch: r1(this.system.pitch ?? 0), yaw: r1(this.system.yaw ?? 0),
            sun: { ...at(f.sun), glow: r1((f.sun.r / 0.075) * 0.5), dim: 1 },
            earth: { ...at(f.earth), lon: r2(f.earthLon), au: r5(f.earthAu) },
            moon: at(f.moon),
            planets: f.spots.map((p, k) => ({ n: p.name, ...at(p), lon: r2(this.astro.planets(new Date(this.lastMs))[k].lon), g: r2(f.draws[k].gain), hi: r2(f.draws[k].hi), v: 1 })),
            ring: { R: s.ringRadius, moonR: 0 },
            ...(this.o.params.capture && this.orrery.ready === ORBIT_BODIES.length ? { orbits: Object.fromEntries(ORBIT_BODIES.map((n, k) => [n, orbit(k)])) } : {}),
            sight: f.sight && { n: f.sight.name, lon: r2(f.sight.lon), sector: f.sight.sector, pts: f.sight.points.map(p => onScreen(p[0], p[1], p[2])) },
        };
    }

    private earthBodies(s: SceneState) {
        const ppu = (d: number) => (this.cssH / 2) / (d * Math.tan((s.fovYDeg * Math.PI) / 360));
        const at = (p: Vec3) => project(s.vp, p, this.cssW, this.cssH);
        const e = at([0, 0, 0]), m = at(s.moonPos), sun = at(s.sunPos);
        const pinW = mat3Apply(s.earthRot, s.youEF), pin = at(pinW);
        const pinSeen = pinW[0] * s.eye[0] + pinW[1] * s.eye[1] + pinW[2] * s.eye[2] > 1;   // on the hemisphere facing the camera
        const dm = Math.hypot(s.eye[0] - s.moonPos[0], s.eye[1] - s.moonPos[1], s.eye[2] - s.moonPos[2]);
        return {
            mirror: this.settings.mirror ? 1 : 0,
            earth: { x: r1(e.x), y: r1(e.y), r: r1(ppu(s.dist)) },
            moon: { x: r1(m.x), y: r1(m.y), r: r1(ppu(dm) * s.moonRadius) },
            pin: { x: r1(pin.x), y: r1(pin.y), v: pinSeen ? 1 : 0 },
            sun: { x: r1(sun.x), y: r1(sun.y), glow: r1(SUN_GLOW * s.ppu), dim: r2(this.sunDim) },
            ring: { cx: r1(s.cx), cy: r1(s.cy), rz: r1(s.rz), R: s.ringRadius, moonR: r5(s.moonRingRadius) },
            pitch: r1(this.cam.pitch), swing: r1(this.swing.value),
            heading: this.heading && { yaw: this.heading.yawDeg, sunAz: this.heading.sunAzDeg, lit: r2(this.heading.lit), bandLat: r1(this.heading.bandLatDeg) },
            planets: this.layer.frames.map(p => ({ n: p.name, lon: r1(p.lon), x: r1(p.x), y: r1(p.y), r: r1(p.look.core), g: r2(p.gain), hi: r2(p.hi), v: p.gain > 0.08 && !p.behindEarth ? 1 : 0 })),
            moonVis: this.scene.ringVisibility().moon,
        };
    }

    // My Sky: every body's altitude, azimuth and place on screen.
    private skyBodies(f: MySkyFrame) {
        const at = (b: { alt: number; az: number; x: number; y: number; v: boolean }) => ({ alt: r2(b.alt), az: r2(b.az), x: r1(b.x), y: r1(b.y), v: b.v ? 1 : 0 });
        return {
            view: 'mysky', mix: r2(this.sky.mix), look: { az: r2(this.look.az), alt: r2(this.look.alt) },
            lat: r2(this.observer.lat), lon: r2(this.observer.lon),
            sun: { ...at(f.sun), glow: r1(f.sun.glow), dim: r2(f.sun.dim) },
            moon: { ...at(f.moon), r: r1(f.moon.r) },
            planets: f.planets.map(p => {
                const a = altAz(f.horizon, normalize(p.pos));
                return { n: p.name, alt: r2(a.alt), az: r2(a.az), x: r1(p.x), y: r1(p.y), g: r2(p.gain), hi: r2(p.hi), v: p.gain > 0.08 ? 1 : 0, edge: p.edge };
            }),
            ring: { R: SKY_RADIUS },
        };
    }

    draw(frame: GlFrame): void {
        if (this.lost || this.disposed) return;
        this.lastMs = frame.date.getTime();
        const dt = Math.min(frame.dtMs, 100) / 1000;
        for (const k of MAP_NAMES) if (this.loaded.has(k)) this.texFade[k] = Math.min(1, this.texFade[k] + dt / TEX_FADE_S);
        if (this.faintLoaded) this.faintFade = Math.min(1, this.faintFade + dt / FAINT_FADE_S);
        const k = frame.reduced ? 1 : 1 - Math.exp(-dt / 0.18);      // reduced motion: the camera does not glide, it cuts
        this.cam.pitch += (this.cam.pitchTarget - this.cam.pitch) * k;
        this.cam.blend += (this.cam.blendTarget - this.cam.blend) * k;
        this.swing = stepStandSwing(this.swing, standTargetDeg(this.o.params.standSide, this.cam.pitchTarget), dt * 1000, frame.reduced);

        const goal = this.sky.on ? 1 : 0;                            // the move into or out of My Sky
        if (this.sky.mix !== goal) {
            const step = Math.min(frame.dtMs, 50) / SKY_MOVE_MS;
            this.sky.mix = frame.reduced ? goal : clamp(this.sky.mix + (goal > this.sky.mix ? step : -step), 0, 1);
        }
        const inSky = this.sky.mix >= 0.5;
        const toSun = this.system.on ? 1 : 0;                        // the move into or out of System (hidden under the dip when it is to or from My Sky)
        if (this.sky.mix > 0) { if (inSky) this.system.m = toSun; }
        else if (this.system.m !== toSun) {
            const step = Math.min(frame.dtMs, 50) / SYSTEM_MOVE_MS;
            this.system.m = frame.reduced ? toSun : clamp(this.system.m + (toSun > this.system.m ? step : -step), 0, 1);
        }

        this.stepStage(frame.dtMs, frame.reduced);

        // The auto tour: nobody has touched it for a while, so it moves to the next view (and stops at once on any input).
        const tour = stepTour(this.tour, {
            enabled: this.settings.tour && this.system.m === 0 && !this.stage?.on, reduced: frame.reduced, hidden: document.hidden, menuOpen: document.getElementById('sky-menu') !== null,
            timeAway: this.paused !== null || this.scrub.dragging || isScrubbed(this.scrub), ready: this.revealed && this.intro.state === 'done',
            touched: this.touched, frame: this.frame(),
        }, frame.dtMs, this.o.params.tourMs ? { idleMs: this.o.params.tourMs[0], dwellMs: this.o.params.tourMs[1] } : undefined);
        this.touched = false;
        this.tour = tour.state;
        if (tour.go) this.setFrame(tour.go);

        const m = inSky ? 0 : this.system.m;
        const ig = inSky || m > 0 ? null : this.introNow(performance.now());
        const t0 = performance.now();
        const base = inSky ? this.buildSky(frame) : this.buildState(frame, ig);
        const s = m > 0 ? this.buildSystem(base, frame, smoother(m)) : base;
        s.dim = ease(Math.abs(this.sky.mix - 0.5) * 2) * (m > 0 && this.settings.mirror ? ease(Math.abs(m - 0.5) * 2) : 1);   // a mirrored Earth flips under a dip
        if (!inSky && this.sky.mix > 0) s.zoom = this.zoomAt(s);
        this.scene.draw(s);
        const common = {
            vp: s.vp, cssW: this.cssW, cssH: this.cssH, sunName: constellationAtLongitude(frame.sky.sunLon),
            dist: s.dist, ringRadius: s.ringRadius, opacity: s.dim, dtMs: frame.dtMs,
        };
        const f = this.skyFrame;
        // The names step back while the System move, or the Instrument's, runs (gone from 0.2 s in until 0.2 s before it
        // lands): moving twenty of them cost a throttled phone several frames a second.
        const stageM = this.stage?.m ?? 0;
        const move = m > 0 && m < 1 ? m : stageM > 0 && stageM < 1 ? stageM : null;
        const names = move === null ? 1 : clamp((Math.abs(move - 0.5) - 0.37) / 0.13, 0, 1);
        const skip = names === 0 && this.namesGone;
        this.namesGone = names === 0;
        common.opacity *= names;
        if (skip) { /* all faded out and nothing moves in them */ }
        else if (inSky && f) {
            this.labels.update({
                ...common, rects: this.skyRects, planets: f.views, anchors: f.anchors, compass: f.compass,
                ...(f.moon.up ? { moon: { x: f.moon.x, y: f.moon.y, r: f.moon.r, earth: { x: f.moon.x, y: f.moon.y - 1, r: 0 }, hidden: !f.moon.v, glyph: f.moon.glyph } } : {}),   // the label hangs below the Moon
                ...(f.sun.alt > 0 ? { sun: { x: f.sun.x, y: f.sun.y, glow: f.sun.glow } } : {}),
            });
        } else if (m > 0 && this.systemFrame) {
            const o = this.systemFrame;
            this.labels.update({ ...common, rects: o.labelRects, planets: o.views, sun: { x: o.sun.x, y: o.sun.y, glow: (o.sun.r / 0.075) * 0.5 } });
        } else {
            if (s.stage) this.drawStageLabels(s, frame.sky.sunLon, s.dim * smoother(s.stage.m) * names);
            else this.stageLabels?.hide();
            const marks = s.stage ? (this.stageLabels?.boxes() ?? []).map(b => ({ x0: b.x - b.w / 2, y0: b.y - b.h / 2, x1: b.x + b.w / 2, y1: b.y + b.h / 2 })) : [];
            const body = this.bodyScreen(s);
            const staged = s.stage ? this.stageFocus(smoother(s.stage.m)) : null;
            this.labels.update({
                ...common, rects: marks.length ? [...s.rects, ...marks] : s.rects,
                moon: { x: body.moon.x, y: body.moon.y, r: body.moon.r, earth: body.earth, hidden: body.moon.hidden, glyph: moonGlyph(frame.sky.elong, this.observer.lat) },
                planets: staged ? [] : this.layer.views,
                sun: this.sunScreen,
                ...(staged ? { gains: { names: staged.names, moon: staged.moonName } } : {}),
                ...(ig ? { progress: (i: number, n: number) => labelProgress(ig.t, i, n) } : {}),
            });
        }
        if (!s.stage) this.stageLabels?.hide();
        const o = m > 0 ? this.systemFrame : null;
        const narrow = this.cssW < 768 || this.cssH < 480;           // no rhythm controls there
        const atNow = !this.o.params.wallpaper && !frame.frozen && this.paused === null && this.rate < 5;     // a wallpaper gives no hints (drag, YEAR)
        if (wallpaperOverlay()?.compact) this.labels.setNote(null);      // a phone's wallpaper: only what reads at a glance
        else if (o) this.labels.setNote(systemNote(o.earthLon, o.earthAu, atNow, narrow, o.sight !== null), s.dim * smoother(m));
        else this.labels.setNote(inSky && f ? skyNote(this.look, this.observer.place, f.sun.alt) : null, s.dim);
        this.labels.setTitle(ig ? ig.parts.title : 0);
        this.publishBodies(s);
        const act = this.perf.frame(frame.dtMs, performance.now() - t0, performance.now(), this.scene.gpuMs());
        if (act.scale !== undefined) { this.renderScale = act.scale; this.applySize(); }
        if (act.fallback) this.o.onFallback('slower than 20 fps for 5 s', true);
        this.perf.paint(performance.now());

        if (!this.ready && ((this.loaded.has('earthDay') && this.starsLoaded) || performance.now() - this.t0 > READY_TIMEOUT_MS)) {
            this.ready = true;
            this.perf.arm(performance.now());
            this.o.canvas.dataset.glReady = '1';
            this.o.onReady();
            this.prepareSystem();
        }
    }

    // System's orbits, sampled in idle moments once the sky is up, so the move there does not pay for them.
    private prepareSystem(): void {
        const later = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 60));
        later(() => { if (!this.disposed && this.orrery.sample(new Date(this.lastMs))) this.prepareSystem(); });
    }

    dispose(): void {
        this.disposed = true;
        if (this.o.params.wallpaper) setWallpaperOverlay(null);
        this.unwatch();
        this.detachInput();
        this.keys.detach();
        for (const t of TOUCH_EVENTS) window.removeEventListener(t, this.onTouch);
        this.nameCanvases(false);
        this.unmountPerf?.();
        this.labels.dispose();
        this.stageLabels?.dispose();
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
