import { businessTime } from '../../lib/today';
import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import {
  Card,
  Empty,
  LoadingState,
  FieldStack,
  Grid,
  Icon,
  Tag,
} from '../../components/ui';
import { Submit } from './Submit';

export function PlatformAppeals() {
  const q = api.usePlatformControllerAppeals();
  if (!q.data)
    return q.error ? (
      <Notice error={q.error} />
    ) : (
      <LoadingState>正在读取申诉…</LoadingState>
    );
  return q.data.data.length ? (
    <FieldStack>
      <h3>待处理申诉 · {q.data.data.length} 条</h3>
      {q.data.data.map((a) => (
        <Card stack key={a.id}>
          <div className="tw:flex tw:items-center tw:gap-sm">
            <Icon name="Phonebook" className="tw:text-accent" />
            <strong className="tw:flex-1 tw:tabular-nums tw:wrap-anywhere">
              {a.phone}
            </strong>
            <Tag tone="warning">待审核</Tag>
          </div>
          <small className="tw:tabular-nums">
            有效期至 {businessTime(a.expiresAt)}
          </small>
          <Grid columns={2}>
            {[true, false].map((enabled) => (
              <Submit
                key={String(enabled)}
                danger={!enabled}
                label={enabled ? '通过' : '拒绝'}
                confirm={
                  '确认' +
                  (enabled ? '通过' : '拒绝') +
                  '手机号 ' +
                  a.phone +
                  ' 的申诉？'
                }
                save={() =>
                  api.platformControllerReviewAppeal(a.id, {
                    enabled,
                  })
                }
              />
            ))}
          </Grid>
        </Card>
      ))}
    </FieldStack>
  ) : (
    <Card>
      <Empty>暂无待处理申诉</Empty>
    </Card>
  );
}
