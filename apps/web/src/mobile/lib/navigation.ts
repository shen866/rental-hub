export function directBackFallback(pathname: string) {
  if (pathname === '/leases/new') return '/leases';
  if (/^\/rooms\/[^/]+$/.test(pathname)) return '/apartments';
  if (/^\/apartments\/[^/]+\/rooms$/.test(pathname)) return '/apartments';
  if (/^\/apartments\/[^/]+$/.test(pathname)) return '/apartments';
  if (/^\/leases\/[^/]+$/.test(pathname)) return '/leases';
  return '/';
}
