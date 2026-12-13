/**
 * Some free hosts (notably InfinityFree) answer requests that do not carry their browser-check
 * cookie with an HTML challenge page. Manifest requests are made without cookies by default,
 * which would break "Install app". `index.html` therefore asks for the manifest with credentials,
 * and this module adds a second safety net: if the manifest still is not valid JSON, an equivalent
 * manifest (with absolute URLs) is generated and attached as a blob.
 */

export function buildInlineManifest(baseUri: string): Record<string, unknown> {
  const abs = (p: string) => new URL(p, baseUri).href;
  return {
    name: 'FX Sim Terminal – Simulated Forex Trading',
    short_name: 'FX Sim',
    description: 'Offline educational Forex trading simulator. All prices are simulated; no real trading.',
    start_url: abs('./'),
    scope: abs('./'),
    display: 'standalone',
    orientation: 'any',
    background_color: '#0b101a',
    theme_color: '#0b101a',
    categories: ['finance', 'education'],
    icons: [
      { src: abs('icons/icon-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: abs('icons/icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: abs('icons/maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

export async function ensureValidManifest(): Promise<void> {
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link || link.href.startsWith('blob:')) return;
  try {
    const res = await fetch(link.href, { credentials: 'include' });
    JSON.parse(await res.text());
  } catch {
    try {
      const blob = new Blob([JSON.stringify(buildInlineManifest(document.baseURI))], { type: 'application/manifest+json' });
      link.removeAttribute('crossorigin');
      link.href = URL.createObjectURL(blob);
    } catch (e) {
      console.error('[pwa] could not attach fallback manifest', e);
    }
  }
}
