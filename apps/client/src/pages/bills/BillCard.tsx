import { clsx } from 'clsx';
import { surfaceClasses } from '../../components/ui/styles';
import { Button, Tag } from '../../components/ui';

export function BillCard({
  title,
  detail,
  amount,

  paid,
  statusLabel,
  onSend,
  onCollect,
  onDetail,
  onView,
  blocked,
}: {
  title: string;
  detail: string;
  amount: string;

  onView?: () => void;
  onDetail?: () => void;
  blocked?: boolean;
  paid: boolean;
  statusLabel?: string;
  onSend?: () => void;
  onCollect?: () => void;
}) {
  return (
    <div>
      <section
        className={clsx(
          surfaceClasses,
          'tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-x-sm tw:gap-y-0.5 tw:items-center',
          'tw:wrap-anywhere tw:desktop:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.65fr)_auto] tw:desktop:gap-x-lg',
          'tw:[padding:var(--row-pad)]',
        )}
      >
        <h3
          className={clsx(
            'tw:flex tw:flex-wrap tw:items-center tw:gap-y-xs tw:gap-x-sm',
            'tw:max-mini:gap-x-xs',
            'tw:text-row-title tw:leading-[1.4] tw:font-semibold',
          )}
        >
          {onDetail ? (
            <Button
              appearance="plain"
              className="tw:text-text tw:p-0 tw:min-h-0 tw:font-semibold"
              aria-label={title + ' 账单明细'}
              onClick={onDetail}
            >
              {title}
            </Button>
          ) : (
            <span>{title}</span>
          )}
          {paid && onView ? (
            <Tag compact tone={statusLabel ? 'neutral' : 'success'}>
              {statusLabel ?? '已结清'}
            </Tag>
          ) : (
            <Tag compact tone="neutral">
              待收
            </Tag>
          )}
        </h3>
        <p className="tw:m-0 tw:text-caption">{detail}</p>
        <h2
          className={clsx(
            'tw:text-amount tw:tabular-nums tw:max-narrow:text-subtitle tw:leading-[1.3]',
            paid ? 'tw:text-paid-fg' : 'tw:text-due-fg',
          )}
        >
          {amount}
        </h2>
        <div className="tw:col-start-2 tw:row-[1/4] tw:desktop:col-start-4 tw:desktop:row-[1/2] tw:self-center tw:gap-sm tw:max-narrow:gap-1.25 tw:flex tw:items-center">
          {onSend && (
            <Button
              className={iconClasses}
              aria-label="查看并复制账单"
              title="查看并复制账单"
              appearance="outlinedIcon"
              icon="Send"
              iconSize={22}
              onClick={onSend}
            >
              查看账单
            </Button>
          )}
          {paid ? (
            onView ? (
              <Button appearance="soft" onClick={onView}>
                查看账单
              </Button>
            ) : (
              <Tag compact tone="success">
                已结清
              </Tag>
            )
          ) : (
            onCollect && (
              <Button
                className={iconClasses}
                aria-label="登记收款"
                title="登记收款"
                disabled={blocked}
                appearance="primary"
                icon="Charge"
                iconSize={24}
                onClick={onCollect}
              >
                登记收款
              </Button>
            )
          )}
        </div>
      </section>
    </div>
  );
}

const iconClasses = clsx(
  'tw:size-hit tw:p-0 tw:desktop:w-auto tw:desktop:px-md tw:desktop:text-label tw:desktop:gap-xs tw:max-desktop:gap-0 tw:max-desktop:[&>span]:hidden',
  'tw:[--icon-height:var(--hit)] tw:[--icon-radius:var(--group-radius)] tw:rounded-group',
);
