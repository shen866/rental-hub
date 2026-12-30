import type { Bill } from '@rental-hub/api-client';
import { Button, Icon, Tag } from '../../components/ui';
import { money } from '../../lib/money';
import { statuses } from './billStatuses';

export function StatementFee({
  fee,
  onOpen,
}: {
  fee: Bill;
  onOpen: () => void;
}) {
  const { status, totalAmount } = fee;
  const special =
    status === 'UNVERIFIED' ||
    status === 'REFUND_PENDING' ||
    status === 'VOID' ||
    status === 'WRITTEN_OFF';
  return (
    <Button
      appearance="plain"
      className="tw:w-full tw:gap-sm tw:py-md tw:px-0 tw:divider-b tw:text-left tw:wrap-anywhere"
      onClick={onOpen}
    >
      <span className="tw:flex tw:flex-1 tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-xs tw:text-caption tw:font-normal tw:text-secondary">
        {fee.name}
        {special && (
          <Tag
            compact
            tone={
              status === 'VOID' || status === 'WRITTEN_OFF'
                ? 'neutral'
                : 'warning'
            }
          >
            {statuses[status]}
          </Tag>
        )}
      </span>
      <strong className="tw:tabular-nums tw:text-right">
        {totalAmount == null ? '待确认' : money(totalAmount)}
      </strong>
      <Icon name="Right" size={14} />
    </Button>
  );
}
