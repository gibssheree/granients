// Run with the studio's dev server (pnpm dev), then open /packages/granients/examples/react.html.
// Imports the built package, as an app would after `npm install granients`.
import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Gradient } from '../dist/react.js';
import type { GradientHandle } from '../types/react';

const PRESETS = ['gradients/mesh-gradient', 'gradients/holographic-gradient', 'liquid/blob-animation'];

function Demo() {
  const [i, setI] = useState(0);
  const [warm, setWarm] = useState(false);
  const ref = useRef<GradientHandle>(null);
  const [shot, setShot] = useState<string | null>(null);
  return (
    <>
      <Gradient
        ref={ref}
        id="hero"
        preset={PRESETS[i]}
        colors={warm ? ['#ff5f6d', '#ffc371', '#ff9a8b'] : undefined}
        speed={0.6}
        style={{ height: '60vh', display: 'grid', placeItems: 'center', textAlign: 'center' }}
      >
        <div>
          <h1 style={{ fontSize: 48, margin: 0 }}>{PRESETS[i]}</h1>
          <p>
            <button onClick={() => setI((i + 1) % PRESETS.length)}>Next style</button>{' '}
            <button onClick={() => setWarm(!warm)}>{warm ? 'Own colours' : 'Warm colours'}</button>{' '}
            <button onClick={async () => setShot(URL.createObjectURL(await ref.current!.snapshot({ width: 600 })))}>Snapshot</button>
          </p>
        </div>
      </Gradient>
      {shot && <img id="shot" src={shot} alt="Snapshot" style={{ width: 300, margin: 16, borderRadius: 8 }} />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
