import { useState } from 'react';
import {
  platformControllerReplayEvent,
  usePlatformControllerFailedEvents,
} from '@rental-hub/api-client';
import { Submit } from '@rental-hub/frontend/Submit';
import {
  Button,
  Card,
  Empty,
  LoadingState,
  SearchField,
  Tag,
} from '@rental-hub/ui';
import { businessTime } from '@rental-hub/ui/calendar';
import { RequestFailure } from '../RequestFailure';

const types: Record<string, string> = {
  'lease.signed': '租约签约',
  'lease.activated': '租约生效',
  'lease.auto-renewed': '租约自动续租',
  'lease.terminated': '租约终止',
  'master-lease.signed': '拿房合同签约',
  'master-lease.terminated': '拿房合同终止',
  'master-lease.expired': '拿房合同到期',
  'bill.generated': '账单生成',
  'payment.recorded': '收款入账',
  'payment.reversed': '收款冲正',
  'payment.refunded': '收款退款',
  'disbursement.recorded': '付款入账',
  'disbursement.reversed': '付款冲正',
  'checkout.settled': '退房结算',
  'deposit.settled': '押金清算',
};

export default function FailedEvents({ back }: { back: () => void }) {
  const q = usePlatformControllerFailedEvents({
    request: { cache: 'no-store' },
  });
  const [term, setTerm] = useState('');
  const keyword = term.trim().toLowerCase();
  const events = q.data?.data
    .map((event) => ({
      ...event,
      title: Object.hasOwn(types, event.eventType)
        ? types[event.eventType]
        : event.eventType,
    }))
    .filter((e) =>
      [e.title, e.eventType, e.apartmentName, e.apartmentId, e.id, e.lastError]
        .join(' ')
        .toLowerCase()
        .includes(keyword),
    );
  return (
    <div className="tw:mx-auto tw:grid tw:max-w-3xl tw:gap-lg">
      <div className="tw:flex tw:items-center tw:gap-sm">
        <Button appearance="plain" onClick={back}>
          返回
        </Button>
        <h1 className="tw:mr-auto">异常事件管理</h1>
        <Button
          appearance="soft"
          disabled={q.isFetching}
          onClick={() => void q.refetch()}
        >
          刷新
        </Button>
      </div>
      {q.error ? (
        <RequestFailure
          error={q.error}
          busy={q.isFetching}
          retry={() => void q.refetch()}
        />
      ) : !events ? (
        <LoadingState>正在读取异常事件…</LoadingState>
      ) : (
        <>
          <p className="tw:text-secondary">
            仅显示自动重试次数已耗尽的事件。请先排除故障，再提交重放。提交后系统会重新尝试投递，若再次耗尽重试次数，事件会重新出现在这里。
          </p>
          <SearchField
            aria-label="搜索异常事件"
            placeholder="搜索公寓、事件类型或编号"
            value={term}
            onChange={setTerm}
          />
          <h2>投递失败 · {events.length} 条</h2>
          {!events.length && (
            <Card>
              <Empty>{keyword ? '没有匹配的异常事件' : '暂无异常事件'}</Empty>
            </Card>
          )}
          {events.map((e) => (
            <Card key={e.id} stack className="tw:min-w-0 tw:wrap-anywhere">
              <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-sm">
                <h3>
                  {e.apartmentName} · {e.title}
                </h3>
                <Tag tone="error">已尝试 {e.attempts} 次</Tag>
              </div>
              <div className="tw:text-secondary tw:text-caption tw:tabular-nums">
                <p>
                  事件创建于 {businessTime(e.createdAt)} · {e.eventType}
                </p>
                <p>事件编号 · {e.id}</p>
                <p>公寓编号 · {e.apartmentId}</p>
              </div>
              <p>失败原因 · {e.lastError || '未记录错误信息'}</p>
              {e.suspended ? (
                <p className="tw:text-warning-fg">
                  公寓已停用，恢复服务后才能重放
                </p>
              ) : (
                <div className="tw:flex tw:justify-end">
                  <Submit
                    secondary
                    label="提交重放"
                    confirm={`确认将「${e.apartmentName}」的${e.title}事件（${e.id}）重新加入投递队列？`}
                    save={() =>
                      platformControllerReplayEvent(e.apartmentId, e.id)
                    }
                  />
                </div>
              )}
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
