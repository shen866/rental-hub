/** 旧菜单标识同时作为登录目的地。跨应用只传标识，路径由两端共同解析。 */
export const adminRoutes = {
  home: '/',
  users: '/accounts/users',
  rolesAdmin: '/accounts/roles',
  handover: '/accounts/handover',
  appeals: '/accounts/appeals',
  platformApts: '/apartments',
  quota: '/quotas',
  sms: '/services/sms',
  model: '/services/ai',
  'model-config': '/services/ai/models',
  audit: '/audit',
  ops: '/ops',
  failedEvents: '/ops/events',
} as const;
export type Destination = keyof typeof adminRoutes;

export function destinationFor(path: string) {
  const normalized = path.replace(/\/+$/, '') || '/';
  return (Object.keys(adminRoutes) as Destination[]).find(
    (key) => adminRoutes[key] === normalized,
  );
}

export function isDestination(value: string | null): value is Destination {
  return !!value && Object.hasOwn(adminRoutes, value);
}
