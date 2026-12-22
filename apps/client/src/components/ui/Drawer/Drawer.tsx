import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { Button } from '../Button';
import { DrawerActivity } from './drawerBusy';
import { drawerBodyPadding, drawerFooterClasses } from '../layoutStyles';
import { Modal } from '../Modal/Modal';

/**
 * 任务抽屉。保留列表位置的同时查看详情或办理任务。
 * title 标明任务，onClose 退出，嵌套步骤通过 onBack 返回。
 * footer 放固定操作或提示。表单内的提交栏由表单自行布局。
 * className、bodyClassName、footerClassName 承载页面专属布局；不传时使用默认抽屉布局。
 * 正文独立滚动，子元素布局由调用方控制。cancelLabel 用文字取消并隐藏关闭按钮。
 * 抽屉的返回与关闭拥有独立语义，写入期间禁止中断。
 *
 * @example
 * ```tsx
 * <Drawer title="房间详情" onClose={close} footer={<Button onClick={save}>保存</Button>}>{details}</Drawer>
 * ```
 */
export default function Drawer({
  title,
  children,
  footer,
  onClose,
  onBack,
  grouped = false,
  headerExtra,
  className = '',
  bodyClassName,
  footerClassName,
  cancelLabel,
  busy: pending = false,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;

  grouped?: boolean;
  headerExtra?: ReactNode;
  className?: string;
  bodyClassName?: string;
  footerClassName?: string;

  busy?: boolean;
} & (
  | { onBack?: () => void; cancelLabel?: never }
  | { cancelLabel: string; onBack?: never }
)) {
  const heading = useId();
  const [count, report] = useState(0);
  const busy = pending || count > 0;
  return (
    <DrawerActivity.Provider value={report}>
      <Modal
        labelledBy={heading}
        surfaceClassName={clsx(
          sheetClasses,
          grouped ? 'tw:bg-page' : 'tw:bg-surface',
          className,
        )}
        label={title}
        onClose={onClose}
        busy={busy}
      >
        <header className="tw:flex-none tw:z-5">
          <div
            className={clsx(
              'tw:grid tw:grid-cols-[--spacing(10)_minmax(0,1fr)_--spacing(10)] tw:items-center tw:gap-sm',
              'tw:pt-[var(--drawer-head-top,var(--bar-y))] tw:pb-(--bar-y) tw:px-(--panel-x)',
              'tw:divider-b tw:bg-surface',
            )}
          >
            {cancelLabel ? (
              <Button
                className={clsx(
                  'tw:flex-none tw:gap-1.75',
                  'tw:min-w-0 tw:w-10 tw:h-10 tw:min-h-10 tw:p-0',
                  'tw:font-normal tw:text-accent tw:text-body-size tw:leading-[1.3] tw:whitespace-nowrap',
                  'tw:rounded-button',
                )}
                appearance="plain"
                disabled={busy}
                onClick={onClose}
              >
                {cancelLabel}
              </Button>
            ) : onBack ? (
              <Button
                className={headerButtonClasses}
                appearance="round"
                label="返回"
                icon="Left"
                disabled={busy}
                onClick={onBack}
              />
            ) : (
              <span />
            )}
            <h2
              id={heading}
              className="tw:min-w-0 tw:m-0 tw:leading-6 tw:text-section-title tw:text-center tw:wrap-anywhere"
            >
              {title}
            </h2>
            {cancelLabel ? (
              <span />
            ) : (
              <Button
                className={headerButtonClasses}
                appearance="round"
                label="关闭"
                icon="Close"
                iconSize={18}
                disabled={busy}
                onClick={onClose}
              />
            )}
          </div>
          {headerExtra}
        </header>
        <div
          data-drawer-body=""
          className={clsx(
            'tw:min-h-0 tw:min-w-0',
            'tw:overflow-auto tw:overscroll-contain',
            'tw:[&_[data-note]]:mt-1.5 tw:[&_[data-note]]:mb-md',
            bodyClassName ?? drawerBodyPadding,
          )}
        >
          {children}
        </div>
        {footer && (
          <footer className={footerClassName ?? drawerFooterClasses}>
            {footer}
          </footer>
        )}
      </Modal>
    </DrawerActivity.Provider>
  );
}
const sheetClasses = clsx(
  'tw:open:flex tw:flex-col tw:overflow-hidden',
  'tw:border-0 tw:rounded-[var(--drawer-radius,var(--sheet-radius))]',
  'tw:overscroll-contain',
  'tw:p-0 tw:w-[var(--drawer-width,min(var(--sheet-width),96%))]',
  'tw:max-h-[var(--drawer-max-height,89dvh)]',
  'tw:text-text',
  'tw:backdrop:[backdrop-filter:blur(var(--drawer-blur))]',
  'tw:max-desktop:m-[auto_0_0] tw:max-desktop:w-[var(--drawer-width,100%)]',
  'tw:max-desktop:max-w-full',
  'tw:max-desktop:rounded-[var(--drawer-radius,var(--sheet-radius)_var(--sheet-radius)_0_0)]',
  'tw:motion-reduce:open:[animation:none]',
  'tw:motion-safe:open:animate-[up_.24s_ease-out]',
);

const headerButtonClasses = clsx(
  'tw:flex-none tw:gap-1.75',
  'tw:min-w-0 tw:h-10 tw:min-h-10 tw:p-0',
  'tw:[--round-size:--spacing(10)]',
  'tw:font-normal tw:text-text',
);
