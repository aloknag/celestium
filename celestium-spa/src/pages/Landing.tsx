import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentType, MutableRefObject, ReactElement } from 'react';
import { useReducedMotion } from 'framer-motion';
import { SkyOverlay } from '../components/Sky/SkyOverlay';
import { SkyFrames } from '../components/Sky/SkyFrames';
import { SkyScene } from '../components/Sky/SkyScene';
import type { GlHandle } from '../gl';
import type { Stage } from '../gl/stage';
import type { SkySnapshot } from '../lib/sky';
import type { SkyMode } from '../lib/skyClock';

// The GPU landing's Menu section lives in its lazy chunk; nothing loads it without ?gl=1.
const GlMenuSection = lazy(() => import('../gl').then(m => ({ default: m.GlMenuSection })));

// What a layer over the sky (the Instrument, with ?gl=1) gets to talk to it with.
export interface SceneLink {
  gl: MutableRefObject<GlHandle | null>;
  up: boolean;                              // the GPU sky is the picture
  stage: (stage: Stage | null) => void;     // hold the sky on the layer's dial, or give the view back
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
    <div className="fixed inset-0 overflow-hidden bg-night-bg font-sky-serif text-night-text">
      <SkyScene mode={mode} reduced={reduced} onSnapshot={setSnapshot} glControl={glControl}
        instrument={Instrument !== undefined} stageRef={stageRef} onGl={setGlUp} />
      {Instrument ? <Instrument scene={{ gl: glControl, up: glUp, stage }} /> : (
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
    </div>
  );
}
