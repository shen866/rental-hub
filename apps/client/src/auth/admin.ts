import {
  adminRoutes,
  isDestination,
  type Destination,
} from '@rental-hub/frontend/adminRoutes';

export function adminTarget(
  path: string,
  search: string,
  authenticated: boolean,
): Destination | undefined {
  const url = path.replace(/\/+$/, '');
  if (url === '/system' || url === '/profile/system') return 'home';
  const legacy = /^\/(?:profile|system)\/([^/]+)$/.exec(url)?.[1];
  if (isDestination(legacy)) return legacy;
  if (url !== '/login' || !authenticated) return;
  const next = new URLSearchParams(search).get('admin');
  if (isDestination(next)) return next;
}

export function openAdmin(target: Destination) {
  window.location.replace(
    import.meta.env.BASE_URL + 'admin' + adminRoutes[target],
  );
}
