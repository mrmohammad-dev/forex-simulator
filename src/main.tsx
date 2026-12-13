import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { I18nProvider } from './i18n';
import { initInstallCapture } from './pwa/install';
import { ensureValidManifest } from './pwa/manifestFallback';
import { registerServiceWorker } from './pwa/register';

initInstallCapture();

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');
createRoot(container).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
);

registerServiceWorker();
window.addEventListener('load', () => void ensureValidManifest());
