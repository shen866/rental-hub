import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@rental-hub/ui';

/** 工作区顶栏为标题和页面操作预留空间。 */
export function PageHeader({
  title,
  children,
  onBack,
}: { children: ReactNode } & { title: ReactNode; onBack?: () => void }) {
  return (
    <header
      className={clsx(
        'tw:pt-7 tw:mt-0 tw:mx-0 tw:mb-6',
        'tw:max-desktop:pt-[max(var(--md),env(safe-area-inset-top))] tw:max-desktop:mb-md',
        'tw:max-desktop:gap-sm',
        'tw:flex tw:items-center tw:gap-2.5 tw:justify-between',
        'tw:max-panel:gap-0.75',
      )}
    >
      {onBack && (
        <Button
          appearance="headIcon"
          icon="Left"
          label="返回"
          onClick={onBack}
        />
      )}
      <h1
        className={clsx(
          'tw:max-panel:text-heading tw:max-panel:whitespace-nowrap',
          'tw:min-w-0',
          !onBack && 'tw:shrink-0',
          'tw:overflow-hidden',
          'tw:whitespace-nowrap tw:text-ellipsis',
        )}
      >
        {title}
      </h1>
      {!onBack && (
        <Link
          to="/assistant"
          className={clsx(
            'tw:bg-selected tw:shadow-assistant-link tw:rounded-xl',
            'tw:text-label',
            'tw:px-2.5 tw:min-h-10',
            'tw:max-panel:px-sm',
          )}
          aria-label="小栖AI"
          title="小栖 AI"
        >
          <i
            aria-hidden="true"
            className={clsx(
              'tw:inline-flex tw:gap-1.25 tw:items-center tw:justify-center',
              'tw:w-6 tw:h-4.75',
              'tw:rounded-pill tw:bg-bot-screen tw:shadow-bot-screen',
            )}
          >
            <i className="tw:w-0.75 tw:h-1.75 tw:rounded-meter tw:bg-assistant" />
            <i className="tw:w-0.75 tw:h-1.75 tw:rounded-meter tw:bg-assistant" />
          </i>
          <span className="tw:max-panel:hidden">小栖 AI</span>
        </Link>
      )}
      <div className="tw:flex-1 tw:min-w-0" />
      {children}
    </header>
  );
}
