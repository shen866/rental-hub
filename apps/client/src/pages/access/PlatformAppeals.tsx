import { businessTime } from '../../lib/today';
import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { Disclosure, Empty, LoadingState } from '../../components/ui';
import { Submit } from './Submit';
import { reason } from './platformShared';

export function PlatformAppeals() {
  const q = api.usePlatformControllerAppeals();
  if (!q.data)
    return q.error ? (
      <Notice error={q.error} />
    ) : (
      <LoadingState>正在读取申诉…</LoadingState>
    );
  return q.data.data.length ? (
    q.data.data.map((a) => (
      <Disclosure
        key={a.id}
        summary={a.phone + ' · 有效期至 ' + businessTime(a.expiresAt)}
      >
        {[true, false].map((enabled) => (
          <Submit
            key={String(enabled)}
            reason
            label={enabled ? '通过' : '拒绝'}
            confirm={
              '确认' +
              (enabled ? '通过' : '拒绝') +
              '手机号 ' +
              a.phone +
              ' 的申诉？'
            }
            save={(f) =>
              api.platformControllerReviewAppeal(a.id, {
                enabled,
                reason: reason(f),
              })
            }
          />
        ))}
      </Disclosure>
    ))
  ) : (
    <Empty>暂无待处理申诉</Empty>
  );
}
