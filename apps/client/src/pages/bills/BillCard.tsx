import type { ReactNode } from 'react';
import { clsx } from 'clsx';
import { surfaceClasses } from '../../components/ui/styles';
import { Button, Tag } from '../../components/ui';

export function BillCard({
  apartment,
  roomNo,
  detail,
  amount,
  collectible,
  amountLabel,
  statusLabel,
  onSend,
  onCollect,
  onDetail,
  onView,
  blocked,
}: {
  apartment: string;
  roomNo: string;
  detail: ReactNode;
  amount: string;
  onView?: () => void;
  onDetail?: () => void;
  blocked?: boolean;
  collectible: boolean;
  amountLabel: string;
  statusLabel: string;
  onSend?: () => void;
  onCollect?: () => void;
}) {
  const title = roomNo + ' · ' + apartment;
  return (
    <section
      className={clsx(
        surfaceClasses,
        'tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-x-sm tw:gap-y-xs tw:items-center',
        'tw:max-desktop:row-span-3 tw:max-desktop:grid-rows-subgrid',
        'tw:wrap-anywhere tw:desktop:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.65fr)_auto] tw:desktop:gap-x-lg',
        'tw:[padding:var(--row-pad)]',
      )}
    >
      <h3
        className={clsx(
          'tw:max-desktop:col-span-2 tw:self-start tw:desktop:self-center',
          'tw:flex tw:items-start tw:justify-between tw:gap-x-sm tw:[text-wrap:balance]',
          'tw:max-mini:gap-x-xs',
          'tw:text-row-title tw:leading-[1.4] tw:font-semibold',
        )}
      >
        {onDetail ? (
          <Button
            appearance="plain"
            className="tw:min-w-0 tw:text-left tw:text-text tw:p-0 tw:min-h-0 tw:font-semibold"
            aria-label={apartment + ' · ' + roomNo + ' 账单明细'}
            onClick={onDetail}
          >
            {title}
          </Button>
        ) : (
          <span>{title}</span>
        )}
        <Tag
          compact
          tone={
            statusLabel === '已结清'
              ? 'success'
              : statusLabel === '部分收款' || statusLabel === '待退'
                ? 'warning'
                : 'neutral'
          }
        >
          {statusLabel}
        </Tag>
      </h3>
      <p className="tw:m-0 tw:text-caption tw:tabular-nums">{detail}</p>
      <h2
        className={clsx(
          'tw:max-desktop:self-end tw:text-amount tw:tabular-nums tw:max-narrow:text-subtitle tw:leading-[1.3]',
          collectible || statusLabel === '待退'
            ? 'tw:text-due-fg'
            : 'tw:text-paid-fg',
        )}
      >
        <small className="tw:mr-xs tw:text-caption tw:font-normal">
          {amountLabel}
        </small>
        {amount}
      </h2>
      <div className="tw:col-start-2 tw:row-[2/4] tw:desktop:col-start-4 tw:desktop:row-[1/2] tw:self-center tw:gap-sm tw:max-narrow:gap-1.25 tw:flex tw:items-center">
        {onSend && (
          <Button
            className={iconClasses}
            aria-label="查看并复制账单"
            title="查看并复制账单"
            appearance="outlinedIcon"
            icon="Send"
            iconSize={20}
            onClick={onSend}
          >
            <span className="tw:desktop:hidden">账单</span>
            <span className="tw:max-desktop:hidden">查看账单</span>
          </Button>
        )}
        {onView && (
          <Button appearance="soft" className="tw:min-h-hit" onClick={onView}>
            查看账单
          </Button>
        )}
        {onCollect && (
          <Button
            className={iconClasses}
            aria-label="登记收款"
            title="登记收款"
            disabled={blocked}
            appearance="primary"
            icon="Charge"
            iconSize={20}
            onClick={onCollect}
          >
            <span className="tw:desktop:hidden">收款</span>
            <span className="tw:max-desktop:hidden">登记收款</span>
          </Button>
        )}
      </div>
    </section>
  );
}

const iconClasses = clsx(
  'tw:size-hit tw:p-0 tw:desktop:w-auto tw:desktop:px-md tw:desktop:text-label tw:desktop:gap-xs tw:max-desktop:flex-col tw:max-desktop:gap-0 tw:max-desktop:text-micro',
  'tw:[--icon-height:var(--hit)] tw:[--icon-radius:var(--group-radius)] tw:rounded-group',
);
