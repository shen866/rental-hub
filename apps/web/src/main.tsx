import './client-errors';
import './global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './mobile-renderer';
import App from './App';

const darkAppearance = window.matchMedia('(prefers-color-scheme: dark)');
function syncAppearance() {
  document.documentElement.dataset.prefersColorScheme = darkAppearance.matches
    ? 'dark'
    : 'light';
}
syncAppearance();
darkAppearance.addEventListener('change', syncAppearance);

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('root element not found');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
