import { clsx } from 'clsx';
import type {
  CheckoutDetailDto,
  LeaseDetailResponseDto,
  MoveInDto,
} from '@rental-hub/api-client';
import { useScope } from '../../../auth/useScope';
import { Card, Icon, Flex, Note } from '../../../components/ui';
import { money } from '../../../lib/money';
/** 办理记录页签使用当前租约的详情快照。 */
export function LeaseHistory({
  lease,
  title,
  period,
  moves,
  records,
  apartmentId,
}: {
  lease: LeaseDetailResponseDto;
  title: string;
  period: string;
  moves: MoveInDto[];
  records: CheckoutDetailDto[];
  apartmentId: string;
}) {
  const { can } = useScope();
  const events = [
    ...moves.map((m) => ({
      date: m.receivedAt,
      heading: '入住交接',
      icon: <Icon name="Key" size={18} />,
      body: m.note,
    })),
    ...(can(apartmentId, 'deposit:view')
      ? lease.deposits.flatMap((d) =>
          (d.transactions ?? []).map((t) => ({
            date: t.createdAt,
            icon: <Icon name="Bankcard" size={18} />,
            heading:
              (d.type === 'ROOM' ? '房租押金' : '钥匙押金') +
              { CHARGE: '收取', REFUND: '退还', DEDUCT: '抵扣' }[t.type],
            amount: money(t.amount),
            body: t.note,
          })),
        )
      : []),
    ...(lease.rentChanges ?? []).map((change) => ({
      heading: '协商变更',
      icon: <Icon name="EditS" size={18} />,
      date: change.recordedAt ?? change.effectiveDate,
      body: (
        <div key={change.id}>
          生效日 {change.effectiveDate} · {change.reason}{' '}
          {change.cancelledAt ? '（已取消）' : ''}
          {change.endDate && <p>到期日 {change.endDate}</p>}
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
      const s = c.settlement;
      return {
        date: c.createdAt,
        heading: '退房结算',
        icon: <Icon name="Receipt" size={18} />,
        body: (
          <Flex direction="column" gap="sm">
            <strong>
              {c.terminateDate?.slice(0, 10)} · {c.inspectionNote}
            </strong>
            <span>
              水表 {c.finalWaterReading} · 电表 {c.finalPowerReading}
            </span>
            {s && (
              <>
                <span>
                  租金调整 {money(s.rentAdjustmentAmount)} · 水电{' '}
                  {money(s.utilityAmount)} · 定损 {money(s.damageAmount)}
                </span>
                {s.mergedBills.map((bill) => (
                  <span key={bill.billId}>
                    原待收 · {bill.name} · {bill.ref} · {money(bill.amount)}
                  </span>
                ))}
                <span>
                  可退押金 {money(s.depositReturnedAmount)} · 已抵扣{' '}
                  {money(
                    Math.max(
                      0,
                      s.depositReturnedAmount +
                        Math.min(0, s.settlementNetAmount),
                    ),
                  )}
                </span>
                {c.extraFees?.map((fee, index) => (
                  <span key={index}>
                    {fee.name} {money(fee.amount)}
                  </span>
                ))}
                <strong>结算净额 {money(s.settlementNetAmount)}</strong>
                {s.voidedAt && <span>已作废 · {s.voidReason}</span>}
              </>
            )}
          </Flex>
        ),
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
          <h2 className="tw:text-xl tw:font-semibold">{lease.tenant.name}</h2>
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
      {lease.plannedTransferDate && (
        <Note>
          预约换房 · {lease.plannedTransferDate.slice(0, 10)}
          {lease.planNote && ' · ' + lease.planNote}
        </Note>
      )}
      {lease.checkoutPlan && (
        <Note>预约退房 · {lease.checkoutPlan.terminateDate}</Note>
      )}
      {events.length ? (
        <Card>
          <ol className="tw:m-0 tw:p-0 tw:list-none">
            {events.map((event, i) => (
              <li
                key={event.date + event.heading + i}
                className="tw:flex tw:gap-md"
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
      ) : (
        <Note>暂无办理记录</Note>
      )}
    </Flex>
  );
}
