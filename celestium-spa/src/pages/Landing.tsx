import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentType, CSSProperties, MutableRefObject, ReactElement } from 'react';
import { useReducedMotion } from 'framer-motion';
import { SkyOverlay } from '../components/Sky/SkyOverlay';
import { SkyFrames } from '../components/Sky/SkyFrames';
import { SkyScene } from '../components/Sky/SkyScene';
import type { GlHandle } from '../gl';
import type { Stage } from '../gl/stage';
import { parseGlParams } from '../lib/glParams';
import { screenScale } from '../lib/wallpaperStage';
import type { WallpaperScreenInfo } from '../lib/wallpaperKit';
import type { SkySnapshot } from '../lib/sky';
import type { SkyMode } from '../lib/skyClock';

// The GPU landing's Menu section lives in its lazy chunk; nothing loads it without ?gl=1.
const GlMenuSection = lazy(() => import('../gl').then(m => ({ default: m.GlMenuSection })));
// ?wallpaper=1: the views take turns, with its own words over them (gl/wallpaper.ts, a chunk of its own).
const Wallpaper = lazy(() => import('../gl/wallpaper').then(m => ({ default: m.Wallpaper })));

// What a layer over the sky (the Instrument, with ?gl=1) gets to talk to it with.
export interface SceneLink {
  gl: MutableRefObject<GlHandle | null>;
  up: boolean;                              // the GPU sky is the picture
  stage: (stage: Stage | null) => void;     // hold the sky on the layer's dial, or give the view back
  wallpaper?: WallpaperScreenInfo;          // ?wallpaper=1: what the screen asks of the layer
}

// ?wallpaper=1: the page is laid out as a screen about 1080 px on its short side and scaled up to fill bigger ones, so the
// type keeps its size as seen (lib/wallpaperStage.ts).
function useStageStyle(wallpaper: boolean): CSSProperties | undefined {
  const [[w, h], setSize] = useState(() => [window.innerWidth, window.innerHeight]);
  useEffect(() => {
    if (!wallpaper) return;
    const resized = () => setSize([window.innerWidth, window.innerHeight]);
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, [wallpaper]);
  const s = screenScale(w, h);
  return wallpaper ? { right: 'auto', bottom: 'auto', width: w / s, height: h / s, transform: `scale(${s})`, transformOrigin: '0 0' } : undefined;
}

export function Landing({ instrument: Instrument }: { instrument?: ComponentType<{ scene: SceneLink }> }): ReactElement {
  const [mode, setMode] = useState<SkyMode>('now');
  const [snapshot, setSnapshot] = useState<SkySnapshot | null>(null);
  const reduced = useReducedMotion() ?? false;
  const glControl = useRef<GlHandle | null>(null);   // only ever set with ?gl=1, once the GPU renderer is up
  const [glUp, setGlUp] = useState(false);
  const stageRef = useRef<Stage | null>(null);       // what the layer asked for, kept for a renderer that is not up yet
  const stage = useCallback((s: Stage | null) => {
    stageRef.current = s;
    glControl.current?.setStage(s);
  }, []);
  const [{ wallpaper }] = useState(() => parseGlParams(window.location.search));   // a fact of the page load
  const [wallpaperScreen, setWallpaperScreen] = useState<WallpaperScreenInfo>();
  const scene: SceneLink = { gl: glControl, up: glUp, stage, wallpaper: wallpaperScreen };
  const stageStyle = useStageStyle(wallpaper);

  // The rhythm controls are hidden on phones and short windows: never leave the sky
  // simulated or paused once there is no way back to NOW.
  useEffect(() => {
    const withControls = window.matchMedia('(min-width: 768px) and (min-height: 480px)');
    const onChange = (e: MediaQueryListEvent) => {
      if (!e.matches) setMode('now');
    };
    withControls.addEventListener('change', onChange);
    return () => withControls.removeEventListener('change', onChange);
  }, []);

  // The HUD's grain, scanlines and header flicker are switched off by index.css
  // while this attribute is present.
  useEffect(() => {
    document.documentElement.dataset.theme = 'sky';
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, []);

  return (
    // A wallpaper takes no input at all: inert, so nothing in it can be pointed at, focused or scrolled.
    <div inert={wallpaper} style={stageStyle} className="fixed inset-0 overflow-hidden bg-night-bg font-sky-serif text-night-text">
      <SkyScene mode={mode} reduced={reduced} onSnapshot={setSnapshot} glControl={glControl}
        instrument={Instrument !== undefined} stageRef={stageRef} onGl={setGlUp} />
      {Instrument ? <Instrument scene={scene} /> : !wallpaper && (
        <>
          <SkyOverlay
            snapshot={snapshot}
            mode={mode}
            onModeChange={setMode}
            menuExtra={snapshot?.glFrame ? <Suspense fallback={null}><GlMenuSection controlRef={glControl} /></Suspense> : undefined}
          />
          <SkyFrames frame={snapshot?.glFrame} onFrame={f => glControl.current?.setFrame(f)} />
        </>
      )}
      {wallpaper && <Suspense fallback={null}><Wallpaper scene={scene} snapshot={snapshot} onScreen={setWallpaperScreen} /></Suspense>}
    </div>
  );
}
