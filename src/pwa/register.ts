import { registerSW } from 'virtual:pwa-register';
import { controller } from '../app/controller';

/** Register the service worker (production builds only; the plugin is inert in dev). */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  try {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        controller.markUpdateAvailable();
      },
      onOfflineReady() {
        controller.markOfflineReady();
      },
      onRegisterError(error: unknown) {
        console.error('[pwa] service worker registration failed', error);
      },
    });
    controller.setUpdateHandler(() => {
      void updateSW(true);
    });
  } catch (e) {
    console.error('[pwa] service worker unavailable', e);
  }
}
