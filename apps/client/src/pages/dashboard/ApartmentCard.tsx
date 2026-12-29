import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { surfaceClasses } from '../../components/ui/styles';
import { Button, Icon, Tag } from '../../components/ui';

type Apartment = {
  title: string;
  address?: string;
  status?: string;
  occupied?: number;
  total?: number;
  vacant?: number;
  preview?: ReactNode;
  onOpen: () => void;
  onRooms?: () => void;
};
/** 摘要和速览使用独立按钮，缺少授权的数字和矩阵均不展示。 */
export function ApartmentCard({
  title,
  address,
  status,
  total,
  vacant,
  occupied,
  preview,
  onOpen,
  onRooms,
}: Apartment) {
  return (
    <article
      data-drawer-surface=""
      className={clsx(
        surfaceClasses,
        'tw:scroll-mt-(--room-top)',
        'tw:hover:not-has-[button:hover:last-child]:shadow-hover-card',
        'tw:p-[var(--row-pad)]',
        'tw:relative tw:overflow-hidden',
        'tw:cursor-pointer',
      )}
    >
      <div className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-sm">
        <Button
          appearance="plain"
          className={clsx(
            "tw:after:absolute tw:after:inset-0 tw:after:content-['']",
            'tw:flex tw:flex-col tw:items-start tw:gap-2.25 tw:static',
            'tw:min-w-0 tw:p-0',
            'tw:text-inherit tw:font-normal',
            'tw:rounded-button',
          )}
          onClick={onOpen}
        >
          <span
            className={clsx(
              'tw:flex tw:items-start tw:gap-2.5 tw:justify-start',
              'tw:w-full',
              'tw:text-section-title tw:font-[650] tw:text-left',
              'tw:max-desktop:text-subtitle',
            )}
          >
            <span
              className={clsx(
                'tw:bg-selected tw:rounded-group',
                'tw:w-11.5 tw:h-11.5',
                'tw:grid tw:place-items-center tw:flex-none',
                'tw:text-accent',
                'tw:max-desktop:w-10.5 tw:max-desktop:h-10.5',
                'tw:max-toolbar:hidden',
              )}
            >
              <Icon name="Building" size={25} />
            </span>
            <span className="tw:flex-1 tw:min-w-0 tw:wrap-anywhere">
              <span className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-start tw:gap-sm">
                <span className="tw:[text-wrap:balance]">{title}</span>
                {status && (
                  <Tag
                    tone={
                      status === '在营'
                        ? 'success'
                        : status === '已退出'
                          ? 'neutral'
                          : 'warning'
                    }
                  >
                    {status}
                  </Tag>
                )}
              </span>
              {address && (
                <span className="tw:text-caption tw:font-normal tw:text-secondary tw:mt-0.75 tw:block">
                  {address}
                </span>
              )}
            </span>
          </span>
          {total !== undefined && vacant !== undefined && (
            <span
              className={clsx(
                'tw:flex tw:items-center tw:flex-wrap tw:gap-[clamp(var(--xs),1.6vw,--spacing(2.5))]',
                'tw:text-label',
                'tw:max-handset-wide:text-caption',
                'tw:max-toolbar:text-fine tw:max-toolbar:gap-xs',
              )}
            >
              {total} 间<i className="tw:h-md tw:w-px tw:bg-divider" />
              {occupied !== undefined && (
                <>
                  在租 {occupied}
                  <i className="tw:h-md tw:w-px tw:bg-divider" />
                </>
              )}
              空置 {vacant}
            </span>
          )}
        </Button>
        {onRooms && (
          <Button
            appearance="plain"
            className={clsx(
              'tw:relative tw:z-1',
              'tw:min-w-hit tw:max-w-37 tw:max-small:max-w-21.5 tw:p-0',
              'tw:border-0 tw:bg-transparent tw:rounded-button',
              'tw:hover:opacity-100 tw:hover:bg-selected',
              'tw:text-inherit tw:font-normal',
            )}
            aria-label={'查看' + title + '房间速览'}
            onClick={onRooms}
          >
            {preview ?? (
              <>
                <Icon name="Add" size={20} />
                房间
              </>
            )}
          </Button>
        )}
      </div>
    </article>
  );
}
