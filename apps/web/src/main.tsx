import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';

const mobileUserAgent =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
const App = lazy(
  mobileUserAgent.test(navigator.userAgent)
    ? () => import('./mobile/app/App')
    : () => import('./desktop/App'),
);
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('root element not found');

createRoot(rootElement).render(
  <StrictMode>
    <Suspense fallback={null}>
      <App />
    </Suspense>
  </StrictMode>,
);
