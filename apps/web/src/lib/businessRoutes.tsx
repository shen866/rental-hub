import { useCallback } from 'react';
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  type LinkProps,
  type NavigateProps,
  type NavigateOptions,
  type To,
} from 'react-router-dom';

/** 单组织与公寓复用业务页面。路由注册、链接和命令式跳转使用同一套路径。 */
export function apartmentPath(path: string, id: string) {
  const [, pathname, suffix] = /^([^?#]*)(.*)$/.exec(path) ?? [];
  if (!pathname?.startsWith('/') || pathname.startsWith('/a/')) return path;
  if (
    ['/account', '/my-apartments', '/platform'].some(
      (root) => pathname === root || pathname.startsWith(root + '/'),
    )
  )
    return path;
  if (pathname === '/settings/password') return '/account/password' + suffix;
  if (pathname === '/settings/import-model') return '/platform/model' + suffix;
  const prefix = '/a/' + id;
  if (pathname === '/rooms') return prefix + '/leases/new' + suffix;
  if (pathname === '/apartments') return prefix + '/rooms' + suffix;
  if (pathname === '/apartments/add/new') return '/my-apartments/new';
  if (pathname === '/apartments/add/operating')
    return prefix + '/manage/imports/migration' + suffix;
  if (pathname.startsWith('/apartments/')) {
    const [, , target, ...parts] = pathname.split('/');
    if (target !== id && target !== ':propertyId') return '/my-apartments';
    if (!parts.length && new URLSearchParams(suffix).get('tab') === 'rooms')
      return prefix + '/rooms';
    return (
      prefix + (parts.length ? '/' + parts.join('/') : '/property') + suffix
    );
  }
  if (pathname === '/settings/team') return prefix + '/manage/members' + suffix;
  if (pathname === '/settings/system')
    return prefix + '/manage/preferences' + suffix;
  if (pathname === '/settings/fee-types')
    return prefix + '/manage/fee-types' + suffix;
  if (pathname === '/more') return prefix + '/dashboard' + suffix;
  if (pathname === '/apartment-operations')
    return prefix + '/finance/overview' + suffix;
  const group = pathname.split('/')[1];
  if (['expenses', 'payments', 'deposits', 'bills'].includes(group))
    return prefix + '/finance' + path;
  if (
    ['bookings', 'checkouts', 'work-orders', 'meter-readings'].includes(group)
  )
    return prefix + '/operations' + path;
  if (['imports', 'people'].includes(group)) return prefix + '/manage' + path;
  return prefix + path;
}

function destination(to: To, scopeId?: string): To {
  if (!scopeId) return to;
  if (typeof to === 'string') return apartmentPath(to, scopeId);
  return to.pathname
    ? { ...to, pathname: apartmentPath(to.pathname, scopeId) }
    : to;
}

export function useBusinessNavigate() {
  const navigate = useNavigate();
  const { scopeId } = useParams();
  return useCallback(
    (to: To | number, options?: NavigateOptions) =>
      typeof to === 'number'
        ? navigate(to)
        : navigate(destination(to, scopeId), options),
    [navigate, scopeId],
  );
}

export function BusinessLink({ to, ...props }: LinkProps) {
  const { scopeId } = useParams();
  return <Link {...props} to={destination(to, scopeId)} />;
}

export function BusinessRedirect({ to, ...props }: NavigateProps) {
  const { scopeId } = useParams();
  return <Navigate {...props} to={destination(to, scopeId)} />;
}
