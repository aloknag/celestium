import { lazy, Suspense, useEffect } from 'react';
import type { ReactElement } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { parseGlParams } from './lib/glParams';
import { Dashboard } from './pages/Dashboard';
import { Help } from './pages/Help';
import { Landing } from './pages/Landing';
import type { SceneLink } from './pages/Landing';

const InstrumentPage = lazy(() => import('./gl/instrument/pages').then(m => ({ default: m.InstrumentPage })));
const ManifestoPage = lazy(() => import('./gl/instrument/pages').then(m => ({ default: m.ManifestoPage })));

function InstrumentLayer({ scene }: { scene: SceneLink }) {
  return <Suspense fallback={null}><InstrumentPage scene={scene} /></Suspense>;
}

// With ?gl=1, / and /cosmos are one page: the sky stays alive and only what lies over it changes.
function SkyHost() {
  return <Landing instrument={useLocation().pathname === '/cosmos' ? InstrumentLayer : undefined} />;
}

// /help keeps the old look unless the URL says ?gl=1, as the landing does.
function NewLook({ old, next }: { old: ReactElement; next: ReactElement }) {
  const on = parseGlParams(useLocation().search).enabled;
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
  const gl = parseGlParams(useLocation().search).enabled;
  return (
    <Routes>
      {gl ? (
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

function App() {
  return (
    <BrowserRouter>
      <Pages />
    </BrowserRouter>
  );
}

export default App;
