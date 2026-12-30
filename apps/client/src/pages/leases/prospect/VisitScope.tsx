import { createOperatingSession } from '@rental-hub/api-client';
import { useState, useEffect, type ReactNode } from 'react';
import { TaskScope, useScope, type Scope } from '../../../auth/useScope';
import { Notice } from '../../../components/business';
import { LoadingState } from '../../../components/ui';

/** 从匹配到签约共用独立的全部房源授权，不改变工作台组合。 */
export function VisitScope({ children }: { children: ReactNode }) {
  const { refresh } = useScope();
  const [scope, setScope] = useState<Scope>();
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    const session = createOperatingSession();
    let active = true;
    void session.select({ type: 'ALL', permission: 'room:view' }).then(
      (s) => {
        if (active) setScope(s);
      },
      (e) => {
        if (active) setError(e);
      },
    );
    return () => {
      active = false;
      session.close();
    };
  }, []);
  if (error) return <Notice error={error} retry={refresh} />;
  if (!scope) return <LoadingState>正在读取可查看的公寓…</LoadingState>;
  return <TaskScope.Provider value={scope}>{children}</TaskScope.Provider>;
}
