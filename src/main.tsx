import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import './index.css';
import App from './App';
import { initAuth } from './stores/auth';
import { applyAccent, applyTheme, watchSystemTheme } from './lib/theme';
import { IS_CONFIGURED } from './lib/config';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initInstallPrompt } from './lib/install';

applyTheme();
applyAccent();
watchSystemTheme();
initInstallPrompt();
if (IS_CONFIGURED) initAuth();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </ErrorBoundary>,
);
