import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { createOperatingSession } from '@rental-hub/api-client';
import Notice from '../components/Notice';
import type { Selection } from './ScopePicker';

/** 每次切换都重新解析授权。摘要在服务端独立检查房源、账单和租约权限。 */
export default function OperatingView({
  selection,
  permission,
  refresh,
}: {
  selection: Selection;
  permission: 'bill:view' | 'lease:view' | 'room:view';
  refresh: () => void;
}) {
  const client = useQueryClient();
  const [session] = useState(createOperatingSession);
  const [scope, setScope] =
    useState<Awaited<ReturnType<typeof session.select>>>();
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    const { type, id } = selection;
    void session.select({ type, id, permission }).then(setScope, setError);
    return () => {
      session.close();
      client.removeQueries({ queryKey: ['operating'] });
    };
  }, [client, session, selection, permission]);
  if (error) return <Notice error={error} retry={refresh} />;
  if (!scope) return <Notice message="正在加载经营范围…" />;
  return <Outlet context={{ scope, selection, refresh }} />;
}
