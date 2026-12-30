import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import { useId, useRef } from 'react';
import { flatButtonClasses } from './controlStyles';
import { Modal } from './Modal/Modal';
import styles from './ConfirmationDialog.module.css';
/**
 * 确认弹窗。提交前核对对象、名称与影响范围，焦点默认落在取消，避免误触。
 * children 可放变更明细；busy 期间禁止关闭和重复确认。
 *
 * @example
 * ```tsx
 * <ConfirmationDialog
 *   label="确认删除"
 *   subject="删除 301 房间？"
 *   action="删除"
 *   danger
 *   onConfirm={remove}
 *   onClose={close}
 * />
 * ```
 */
export function ConfirmationDialog({
  label,
  subject,
  action,
  children,
  onConfirm,
  onClose,
  busy = false,
  danger = false,
  dismissible = true,
}: {
  label: string;
  subject: string;
  action: string;
  children?: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
  danger?: boolean;
  dismissible?: boolean;
}) {
  const heading = useId();
  const description = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      labelledBy={heading}
      label={label}
      onClose={onClose}
      busy={busy}
      dismissible={dismissible}
      initialFocus={cancel}
      describedBy={description}
      surfaceClassName={batchConfirmStyle}
      footer={
        <form
          className="tw:flex tw:divider-t"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!busy) onConfirm();
          }}
        >
          <button
            className={clsx(
              'tw:flex-1',
              'tw:text-accent tw:text-control-size',
              'tw:rounded-none',
              'tw:min-h-submit',
              'tw:focus-visible:-outline-offset-4',
            )}
            ref={cancel}
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            取消
          </button>
          <button
            className={clsx(
              danger ? 'tw:text-error-fg' : 'tw:text-accent',
              'tw:flex-1',
              'tw:rounded-none tw:divider-l',
              'tw:min-h-submit',
              'tw:text-control-size tw:font-semibold',
              'tw:focus-visible:-outline-offset-4',
            )}
            disabled={busy}
          >
            {busy ? '处理中…' : action}
          </button>
        </form>
      }
    >
      <h2
        id={heading}
        className="tw:text-section-title tw:mb-xs tw:px-xl tw:wrap-anywhere tw:text-center"
      >
        {label}
      </h2>
      <small id={description} className="tw:block tw:wrap-anywhere tw:px-xl">
        {subject}
      </small>
      <div
        className={clsx(
          'tw:min-w-0 tw:mt-md tw:mx-xl tw:mb-lg',
          'tw:overscroll-contain',
          'tw:text-label',
          styles.fields,
        )}
      >
        {children}
      </div>
    </Modal>
  );
}
const batchConfirmStyle = clsx(
  flatButtonClasses,
  'tw:w-[min(var(--confirm-width),90vw)] tw:pt-xl tw:px-0 tw:pb-0 tw:max-h-[90dvh]',
  'tw:border-0 tw:rounded-dialog tw:bg-surface tw:shadow-modal',
  'tw:text-text tw:text-center',
  styles.dialog,
);
