import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { newPages, parseGlParams } from './lib/glParams';
import { Dashboard } from './pages/Dashboard';
import { Help } from './pages/Help';
import { Landing } from './pages/Landing';
import type { SceneLink } from './pages/Landing';

const ManifestoPage = lazy(() => import('./gl/instrument/pages').then(m => ({ default: m.ManifestoPage })));

// Not React.lazy: a Suspense retry is time-sliced too, and under the GPU sky it took a second. A loaded layer mounts
// within the navigation; the first load mounts it in one go when the chunk arrives (the Menu fetches it ahead).
type InstrumentPage = typeof import('./gl/instrument/pages').InstrumentPage;
let loaded: InstrumentPage | null = null;
function InstrumentLayer({ scene }: { scene: SceneLink }) {
  const [Page, setPage] = useState<InstrumentPage | null>(() => loaded);
  useEffect(() => {
    if (Page) return;
    let gone = false;
    void import('./gl/instrument/pages').then(m => {
      loaded = m.InstrumentPage;
      if (!gone) setPage(() => m.InstrumentPage);
    });
    return () => {
      gone = true;
    };
  }, [Page]);
  return Page ? <Page scene={scene} /> : null;
}

// With the new pages (?gl=1, or the switch in lib/glDefault.ts), / and /cosmos are one page: the sky stays alive and only what lies over it changes.
function SkyHost() {
  return <Landing instrument={useLocation().pathname === '/cosmos' ? InstrumentLayer : undefined} />;
}

// /help keeps the old look unless this URL gets the new pages.
function NewLook({ old, next }: { old: ReactElement; next: ReactElement }) {
  const on = newPages(useLocation().search);
  // The HUD's grain, scanlines and header flicker are off under this attribute (index.css).
  useEffect(() => {
    if (!on) return;
    document.documentElement.dataset.theme = 'sky';
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [on]);
  return on ? <Suspense fallback={<div className="fixed inset-0 bg-night-bg" />}>{next}</Suspense> : old;
}

function Pages() {
  const fresh = newPages(useLocation().search);
  return (
    <Routes>
      {fresh ? (
        <Route element={<SkyHost />}>
          <Route path="/" element={null} />
          <Route path="/cosmos" element={null} />
        </Route>
      ) : (
        <>
          <Route path="/" element={<Landing />} />
          <Route path="/cosmos" element={<Dashboard />} />
        </>
      )}
      <Route path="/help" element={<NewLook old={<Help />} next={<ManifestoPage />} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

// The router renders a navigation in a transition, which React time-slices: with the GPU sky drawing every frame, a phone
// took half a second to put the Instrument up, and the camera waits for it. With ?gl=1 it renders at once.
const SYNC = parseGlParams(window.location.search).enabled;

function App() {
  return (
    <BrowserRouter unstable_useTransitions={SYNC ? false : undefined}>
      <Pages />
    </BrowserRouter>
  );
}

export default App;
