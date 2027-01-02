import { createOperatingSession } from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Outlet } from 'react-router-dom';
import { Notice } from '../components/business';
import { LoadingState } from '@rental-hub/ui';
import type { Selection } from './ScopePicker';

/** 每次切换都重新解析授权。摘要在服务端独立检查房源、账单和租约权限。 */
export default function OperatingView({
  selection,
  fallback,
  apartmentFilter,
  permission,
  refresh,
  removed,
  rename,
}: {
  selection: Selection;
  fallback?: ReactNode;
  apartmentFilter: string | null;
  permission: import('@rental-hub/api-client').ResolveOperatingScopeDto['permission'];
  refresh: () => void;
  removed: (id: string) => void;
  rename: (id: string, name: string) => void;
}) {
  const client = useQueryClient();
  const [session] = useState(createOperatingSession);
  const [scope, setScope] =
    useState<Awaited<ReturnType<typeof session.select>>>();
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    const { type, id } = selection;
    void session
      .select({
        type,
        id,
        permission,
        apartmentIds: apartmentFilter ? [apartmentFilter] : undefined,
      })
      .then(setScope, setError);
    return () => {
      session.close();
      client.removeQueries({ queryKey: ['operating'] });
    };
  }, [client, session, selection, permission, apartmentFilter]);
  if (error) return <Notice error={error} retry={refresh} />;
  if (!scope) return fallback ?? <LoadingState>正在加载公寓组合…</LoadingState>;
  return <Outlet context={{ scope, selection, refresh, removed, rename }} />;
}
