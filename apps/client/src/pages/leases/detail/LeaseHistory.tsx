import { depositEntry } from '../depositEntry';
import { leasesControllerCheckoutCancellations } from '@rental-hub/api-client';
import { useRead } from '../../../auth/useRead';
import { Notice } from '../../../components/business';
import { clsx } from 'clsx';
import type {
  CheckoutDetailDto,
  LeaseDetailResponseDto,
  MoveInDto,
} from '@rental-hub/api-client';
import { useScope } from '../../../auth/useScope';
import { Button, Card, Icon, Flex, Note } from '@rental-hub/ui';
import { money } from '../../../lib/money';
import { CheckoutRecord } from './CheckoutRecord';
/** 办理记录页签使用当前租约的详情快照。 */
export function LeaseHistory({
  lease,
  title,
  period,
  moves,
  records,
  eventAt,
  openContract,
  apartmentId,
}: {
  lease: LeaseDetailResponseDto;
  title: string;
  period: string;
  moves: MoveInDto[];
  records: CheckoutDetailDto[];
  eventAt?: string;
  openContract: () => void;
  apartmentId: string;
}) {
  const { can } = useScope();
  const cancelled = useRead(
    apartmentId,
    ['checkout-cancellations', lease.id],
    (r) => leasesControllerCheckoutCancellations(lease.id, r),
    can(apartmentId, 'lease:view'),
  );
  const events = [
    ...(lease.voidedAt
      ? [
          {
            date: lease.voidedAt,
            heading: '作废合同',
            icon: <Icon name="File" size={18} />,
            body: lease.voidReason || '未填写原因',
          },
        ]
      : []),
    ...(cancelled.data ?? []).map((c) => ({
      date: c.createdAt,
      heading: '取消退房预约',
      icon: <Icon name="File" size={18} />,
      body: '原预约日 ' + c.terminateDate,
    })),
    {
      date: lease.createdAt,
      heading: lease.transferFromLeaseId
        ? '换房签入'
        : lease.renewedFromLeaseId
          ? '续签'
          : '签约',
      icon: <Icon name="File" size={18} />,
      body: (
        <Flex direction="column" align="flex-start" gap="xs">
          <span>合同编号 {lease.ref}</span>
          <Button appearance="link" onClick={openContract}>
            查看合同信息
          </Button>
        </Flex>
      ),
    },
    ...moves.map((m) => ({
      date: m.receivedAt,
      heading: '入住交接',
      icon: <Icon name="Key" size={18} />,
      body: (
        <>
          <p>{m.note}</p>
          <small>经办人 · {m.operatorName || m.operatorId}</small>
        </>
      ),
    })),
    ...(can(apartmentId, 'deposit:view')
      ? lease.deposits.flatMap((d) =>
          (d.transactions ?? []).map((t) => {
            const entry = depositEntry(t);
            return {
              date: t.createdAt,
              icon: <Icon name="Bankcard" size={18} />,
              heading:
                (d.type === 'ROOM' ? '房租押金' : '钥匙押金') + entry.action,
              amount: money(entry.amount),
              body: t.note,
            };
          }),
        )
      : []),
    ...(lease.rentChanges ?? []).map((change) => ({
      heading: change.cancelledAt ? '撤销变更' : '变更合同',
      icon: <Icon name="EditS" size={18} />,
      date: change.cancelledAt ?? change.recordedAt ?? change.effectiveDate,
      body: (
        <div key={change.id}>
          生效日 {change.effectiveDate} · {change.reason}{' '}
          {change.cancelledAt ? '（已取消）' : ''}
          {change.endDate && (
            <p>
              到期日 {change.previousEndDate && change.previousEndDate + ' → '}
              {change.endDate}
            </p>
          )}
          {change.autoRenew != null && (
            <p>自动续住 {change.autoRenew ? '开启' : '关闭'}</p>
          )}
          {change.depositAmount != null && (
            <p>
              约定押金{' '}
              {change.previousDepositAmount != null &&
                money(change.previousDepositAmount) + ' → '}
              {money(change.depositAmount)}
            </p>
          )}
          {change.waterUnitPrice != null && (
            <p>水价 {money(change.waterUnitPrice)} / 吨</p>
          )}
          {change.powerUnitPrice != null && (
            <p>电价 {money(change.powerUnitPrice)} / 度</p>
          )}
          {change.rentAmount != null && <p>租金 {money(change.rentAmount)}</p>}
        </div>
      ),
    })),
    ...lease.amendments.map((a) => ({
      date: a.createdAt,
      heading: a.correction ? '合同更正' : '续租',
      icon: <Icon name={a.correction ? 'EditS' : 'Loop'} size={18} />,
      body: (
        <Flex direction="column" gap="xs">
          {typeof a.before.endDate === 'string' &&
            typeof a.after.endDate === 'string' && (
              <span>
                到期日 {a.before.endDate.slice(0, 10)} →{' '}
                {a.after.endDate.slice(0, 10)}
              </span>
            )}
          {typeof a.after.renewalNote === 'string' && (
            <span>续租备注 · {a.after.renewalNote}</span>
          )}
          {typeof a.after.cancelledCheckoutDate === 'string' && (
            <small>已取消 {a.after.cancelledCheckoutDate} 的退房预约</small>
          )}
        </Flex>
      ),
    })),
    ...records.map((c) => {
      return {
        date: c.createdAt,
        heading: c.isTransferOut ? '换房转出结算' : '退房结算',
        icon: <Icon name="Receipt" size={18} />,
        body: <CheckoutRecord record={c} />,
      };
    }),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return (
    <Flex direction="column" gap="card-gap">
      <section
        data-drawer-surface=""
        className="tw:bg-lease tw:text-inverse tw:rounded-card tw:p-card-pad tw:wrap-anywhere tw:tabular-nums"
      >
        <Flex align="center" justify="space-between" gap="sm" wrap>
          <h2 className="tw:text-xl tw:font-semibold">
            {lease.tenant.name ?? '未登记姓名'}
          </h2>
          <span className="tw:text-caption tw:text-inverse/85">
            {lease.ref}
          </span>
        </Flex>
        <p className="tw:text-caption tw:text-inverse/85">{title}</p>
        <div
          className={clsx(
            'tw:flex tw:justify-between tw:gap-sm',
            'tw:mt-md tw:pt-md',
            'tw:border-t tw:border-inverse/20',
            'tw:text-caption',
          )}
        >
          <span className="tw:shrink-0 tw:text-inverse/85">租期</span>
          <b>{period}</b>
        </div>
      </section>
      {cancelled.error && (
        <Notice
          error={cancelled.error}
          busy={cancelled.isFetching}
          retry={() => void cancelled.refetch()}
        />
      )}
      {lease.plannedTransferDate && (
        <Note>
          预约换房 · {lease.plannedTransferDate.slice(0, 10)}
          {lease.planNote && ' · ' + lease.planNote}
        </Note>
      )}
      {lease.checkoutPlan && (
        <Note>预约退房 · {lease.checkoutPlan.terminateDate}</Note>
      )}
      <small>
        此处展示合同、入住、押金与交接记录。
        {can(apartmentId, 'bill:view') &&
          '收款与退款可在“全部功能 → 办理记录”查看。'}
      </small>
      <Card>
        <ol className="tw:m-0 tw:p-0 tw:list-none">
          {events.map((event, i) => (
            <li
              key={event.date + event.heading + i}
              ref={
                eventAt && event.date === eventAt
                  ? (node) => {
                      node?.scrollIntoView({ block: 'nearest' });
                    }
                  : undefined
              }
              aria-current={
                eventAt && event.date === eventAt ? 'true' : undefined
              }
              className="tw:flex tw:gap-md tw:aria-[current=true]:bg-selected tw:rounded-control"
            >
              <div className="tw:flex tw:flex-col tw:items-center tw:shrink-0">
                <span className="tw:grid tw:place-items-center tw:size-9 tw:rounded-full tw:bg-selected tw:text-accent">
                  {event.icon}
                </span>
                {i < events.length - 1 && (
                  <span className="tw:w-px tw:bg-divider tw:grow" />
                )}
              </div>
              <div
                className={clsx(
                  'tw:min-w-0 tw:flex-1 tw:wrap-anywhere tw:tabular-nums',
                  i < events.length - 1 && 'tw:pb-xl',
                )}
              >
                <Flex justify="space-between" align="center" gap="xs" wrap>
                  <strong>{event.heading}</strong>
                  {'amount' in event && typeof event.amount === 'string' && (
                    <strong>{event.amount}</strong>
                  )}
                </Flex>
                <time
                  dateTime={event.date}
                  className="tw:text-caption tw:text-secondary"
                >
                  {event.date.length === 10
                    ? event.date
                    : new Date(event.date).toLocaleString('zh-CN', {
                        timeZone: 'Asia/Shanghai',
                      })}
                </time>
                {event.body && (
                  <div className="tw:mt-sm tw:text-caption tw:whitespace-pre-wrap">
                    {event.body}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </Flex>
  );
}
