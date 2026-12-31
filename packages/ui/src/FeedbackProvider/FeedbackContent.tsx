import { clsx } from 'clsx';
export const symbols = {
  success: 'M6 12l4 4 8-9',
  info: 'M12 11v6 M12 7v.2',
  error: 'M12 7v6 M12 17v.2',
};
export const feedback = clsx(
  'tw:items-center tw:gap-2.5',
  'tw:pt-2.75 tw:pr-4.5 tw:pb-2.75 tw:pl-3.25',
  'tw:rounded-sheet tw:border tw:border-solid tw:border-feedback-edge tw:bg-banner',
  'tw:shadow-feedback',
  'tw:text-inverse tw:text-body-size tw:font-[550] tw:leading-[1.45] tw:wrap-anywhere',
);
type FeedbackProps = { kind: keyof typeof symbols; message: string };
/** 按反馈类型选择状态图标。 */
export function FeedbackContent({ kind, message }: FeedbackProps) {
  return (
    <>
      <svg
        className={clsx(
          'tw:flex-none tw:rounded-full',
          kind === 'error'
            ? 'tw:bg-toast-error'
            : kind === 'info'
              ? 'tw:bg-toast-info'
              : 'tw:bg-toast-ok',
        )}
        width="21"
        height="21"
        viewBox="0 0 24 24"
        aria-hidden
      >
        <path
          d={symbols[kind]}
          fill="none"
          stroke="var(--inverse)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>{message}</span>
    </>
  );
}
