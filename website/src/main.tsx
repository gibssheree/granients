import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { preloadPage } from './pages/routes';
import './styles.css';

// The page arrives as finished HTML (rendered at build time). Load the code this page needs, then
// render the live version in its place, so the content stays on screen the whole time.
preloadPage(location.pathname.replace(/\/+$/, '') || '/')
  .catch(() => {})
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
