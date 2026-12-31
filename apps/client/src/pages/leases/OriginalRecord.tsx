import { methods } from '../../components/business';
import { Card, Drawer, Flex, Info } from '../../components/ui';
import { money } from '../../lib/money';
import type { Original } from './readDirectory';
import { CheckoutRecord } from './detail/CheckoutRecord';
import { BookingHistory } from './prospect/BookingHistory';
import { localTime } from './prospect/prospectData';

export type RecordSelection = {
  id: string;
  title: string;
  detail: string;
  date: string;
  tail?: string;
  original: Original;
};

/** 使用当前公寓查询返回的原单，避免同房号、同金额的交易串单。 */
export function OriginalRecord({
  record,
  back,
}: {
  record: RecordSelection;
  back: () => void;
}) {
  const { id, title, detail, date, tail, original } = record;
  const payment =
    original.kind === 'payment'
      ? original.row
      : original.kind === 'refund'
        ? original.payment
        : undefined;
  const refundId = original.kind === 'refund' ? original.row.id : null;
  return (
    <Drawer
      size="large"
      grouped
      title={original.kind === 'checkout' ? title : title + '记录'}
      onClose={back}
      onBack={back}
    >
      <Flex direction="column" gap="card-gap">
        <Card stack>
          <h3 className="tw:wrap-anywhere">{detail}</h3>
          <small className="tw:tabular-nums">{date.replace('T', ' ')}</small>
          {tail && (
            <strong className="tw:text-xl tw:tabular-nums">{tail}</strong>
          )}
        </Card>
        <Card>
          {payment && (
            <>
              <Info label="收付方式">
                {
                  methods[
                    original.kind === 'refund'
                      ? original.row.method
                      : payment.method
                  ]
                }
              </Info>
              {refundId && <Info label="原收款编号">{payment.id}</Info>}
              {!refundId && payment.reversedAt && (
                <Info label="已冲正">
                  {localTime(payment.reversedAt).replace('T', ' ')}
                </Info>
              )}
              {payment.allocations
                ?.filter((a) => (a.refundId ?? null) === refundId)
                .map((a) => (
                  <Info key={a.id} label={a.bill?.name || '账单分摊'}>
                    {money(a.amount)}
                    {a.bill?.ref && (
                      <small className="tw:block">{a.bill.ref}</small>
                    )}
                  </Info>
                ))}
              {!refundId && payment.unallocatedAmount > 0 && (
                <Info label="未分配">{money(payment.unallocatedAmount)}</Info>
              )}
              {!refundId &&
                payment.refunds.map((r) => (
                  <Info key={r.id} label="已退款">
                    {money(r.amount)}
                    <small className="tw:block">
                      {localTime(r.refundedAt).replace('T', ' ')}
                    </small>
                  </Info>
                ))}
            </>
          )}
          {original.kind === 'booking' && (
            <>
              <Info label="预计入住">
                {original.row.checkInDate?.slice(0, 10) || '未设置'}
              </Info>
              <Info label="预订状态">
                {original.row.refundedAt
                  ? '已退定金'
                  : original.row.paymentId
                    ? '已转签约'
                    : original.row.closedAt
                      ? '已结束'
                      : '已预订'}
              </Info>
              <BookingHistory apartmentId={id} booking={original.row} />
            </>
          )}
          {original.kind === 'visit' && (
            <>
              {original.row.originalRoomNo && (
                <Info label="原预约房号">{original.row.originalRoomNo}</Info>
              )}
              <Info label="带看时间">
                {localTime(original.row.startsAt).replace('T', ' ')}
              </Info>
              {original.row.closedAt && (
                <Info label="结束时间">
                  {localTime(original.row.closedAt).replace('T', ' ')}
                </Info>
              )}
            </>
          )}
          {original.kind === 'checkout' && (
            <CheckoutRecord record={original.row} />
          )}
          {original.kind === 'deposit' && original.row.method && (
            <Info label="收付方式">{methods[original.row.method]}</Info>
          )}
          {original.kind !== 'checkout' && original.row.note && (
            <Info label="备注">{original.row.note}</Info>
          )}
          <Info label="原单编号">
            <small className="tw:select-all">{original.row.id}</small>
          </Info>
        </Card>
      </Flex>
    </Drawer>
  );
}
