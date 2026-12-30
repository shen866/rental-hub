import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { Button, FieldStack, LoadingState } from '../../components/ui';
import type { Can } from './platformShared';

/** 概览和就绪状态按各自权限加载。 */
export function PlatformOverview({ can }: { can: Can }) {
  const overview = api.usePlatformControllerOverview({
    query: { enabled: can('overview') },
  });
  const health = api.useHealthControllerReadiness({
    query: { enabled: can('health'), retry: false },
  });
  const d = overview.data?.data;
  return (
    <>
      {can('overview') &&
        (d ? (
          <FieldStack>
            <strong>
              {d.users} 用户 · {d.apartments} 公寓 · {d.rooms} 房间
            </strong>
            <small>
              满额用户 {d.fullUsers} · 成员满额 {d.fullMembers} · 房间满额{' '}
              {d.fullRooms} · 超额公寓 {d.exceeded} · 超额用户 {d.exceededUsers}
            </small>
          </FieldStack>
        ) : overview.error ? (
          <Notice error={overview.error} />
        ) : (
          <LoadingState>正在读取概览…</LoadingState>
        ))}
      {can('health') && (
        <Button appearance="soft" onClick={() => void health.refetch()}>
          运行状态 ·{' '}
          {health.isFetching ? '检查中' : health.error ? '异常，重试' : '正常'}
        </Button>
      )}
    </>
  );
}
