import { useEffect, useState } from 'react';

/**
 * Tiny hash router: routes look like `#/terminal`. Hash routing needs no server rewrites,
 * so it works on any static host (InfinityFree included) and when the PWA is installed.
 */
export const ROUTES = ['dashboard', 'market', 'terminal', 'positions', 'orders', 'history', 'statistics', 'settings'] as const;
export type RouteId = (typeof ROUTES)[number];

function parse(): RouteId {
  const raw = window.location.hash.replace(/^#\/?/, '').split(/[?/]/)[0] ?? '';
  return (ROUTES as readonly string[]).includes(raw) ? (raw as RouteId) : 'terminal';
}

export function navigate(route: RouteId): void {
  const target = `#/${route}`;
  if (window.location.hash !== target) window.location.hash = target;
}

export function useRoute(): RouteId {
  const [route, setRoute] = useState<RouteId>(parse);
  useEffect(() => {
    const onChange = () => setRoute(parse());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
