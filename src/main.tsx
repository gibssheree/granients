import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { stage } from './app/stage';
import { clock } from './state/clock';
import { usePrefs } from './state/prefs';
import { useStudio } from './state/store';
import { useView } from './state/view';
import './styles.css';

// Development only: lets the console and scripted checks inspect the app's state.
if (import.meta.env.DEV) {
  (window as unknown as { __studio: unknown }).__studio = { useStudio, usePrefs, useView, clock, stage };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
