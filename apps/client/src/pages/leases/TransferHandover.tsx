import type { TransferHandoverDto } from '@rental-hub/api-client';
import { Button, ListRow } from '../../components/ui';
import { money } from '../../lib/money';
/** 待收账单结清或足额抵扣后才允许试算。 */
export function TransferHandover({
  pending,
  prepare,
  balance,
  offset,
  setOffset,
  collect,
  canCollect,
}: {
  pending: boolean;
  prepare: () => void;
  balance?: TransferHandoverDto;
  offset: boolean;
  setOffset: (value: boolean) => void;
  collect: () => void;
  canCollect: boolean;
}) {
  return (
    <>
      {!pending && (
        <ListRow
          icon="Swap"
          title={balance ? '重新核对原房' : '办理交接'}
          description="按实际办理日交接，核对时将补齐原房账单"
          onClick={prepare}
        />
      )}
      {balance && (
        <>
          <strong>
            交接日期 {balance.handoverDate} · 待收账款{' '}
            {money(balance.unpaidAmount)} · 持有押金{' '}
            {money(balance.roomDepositBalance)}
          </strong>
          {balance.unpaidAmount > 0 && !offset && (
            <>
              <small>
                换房前请先结清原房待收账单。押金足额时可抵扣，余款转入新房。
              </small>
              {canCollect && (
                <Button type="button" onClick={collect}>
                  登记收款
                </Button>
              )}
              {balance.roomDepositBalance >= balance.unpaidAmount && (
                <Button
                  appearance="soft"
                  type="button"
                  onClick={() => setOffset(true)}
                >
                  押金抵扣
                </Button>
              )}
            </>
          )}
          {offset && (
            <Button
              appearance="link"
              type="button"
              disabled={pending}
              onClick={() => setOffset(false)}
            >
              取消押金抵扣 {money(balance.unpaidAmount)}
            </Button>
          )}
        </>
      )}
    </>
  );
}
