import { ActionSheet, Card, type ActionSheetProps } from 'antd-mobile';
import { MoreOutline } from 'antd-mobile-icons';
import {
  useCallback,
  useRef,
  useState,
  type AriaAttributes,
  type ComponentProps,
} from 'react';

type ActionCardProps = Pick<
  ComponentProps<typeof Card>,
  | 'children'
  | 'className'
  | 'bodyClassName'
  | 'headerClassName'
  | 'title'
  | 'extra'
> &
  Pick<AriaAttributes, 'aria-label' | 'aria-haspopup'> & {
    actions?: ActionSheetProps['actions'];
    onOpen?: () => void;
    onView?: () => void;
  };

/**
 * 为整张卡片提供查看入口及可选操作菜单。
 * 只提供查看操作时直接调用 onView。有其他可用操作时，菜单退场并恢复焦点后再执行选中回调。
 * 由调用方提供允许执行的操作，以及能识别当前记录的 aria-label。
 */
export default function ActionCard({
  actions,
  onOpen,
  onView,
  'aria-label': label,
  'aria-haspopup': hasPopup,
  ...cardProps
}: ActionCardProps) {
  const [visible, setVisible] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  const selected = useRef<(() => void) | undefined>(undefined);
  const focusFirstAction = useCallback((element: HTMLButtonElement | null) => {
    element?.focus({ preventScroll: true });
  }, []);
  const entries = onView
    ? [{ key: 'detail', text: '查看详情', onClick: onView }, ...(actions ?? [])]
    : (actions ?? []);
  const directView =
    onView && !actions?.some((action) => !action.disabled) ? onView : undefined;
  const showMenu = entries.length > 0 && !directView;

  function open() {
    if (directView) directView();
    else if (showMenu) setVisible(true);
    else onOpen?.();
  }

  function choose(action: ActionSheetProps['actions'][number]) {
    if (action.disabled || selected.current) return;
    selected.current = action.onClick;
    setVisible(false);
  }

  function afterClose() {
    const action = selected.current;
    selected.current = undefined;
    trigger.current?.focus({ preventScroll: true });
    action?.();
  }

  if (!entries.length && !onOpen) return <Card {...cardProps} />;

  return (
    <>
      <div
        ref={trigger}
        aria-label={label}
        aria-haspopup={showMenu ? 'dialog' : hasPopup}
        aria-expanded={showMenu ? visible : undefined}
        className="record-trigger block h-full rounded-ui-card cursor-pointer focus-visible:[outline:2px_solid_var(--adm-color-primary)]
          focus-visible:[outline-offset:2px]"
        role="button"
        tabIndex={0}
        onClick={open}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (!event.repeat) open();
          }
        }}
      >
        <Card {...cardProps}>
          {showMenu && !onView ? (
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">{cardProps.children}</div>
              <MoreOutline
                className="shrink-0 text-muted text-lg"
                aria-hidden="true"
              />
            </div>
          ) : (
            cardProps.children
          )}
        </Card>
      </div>
      {showMenu && (
        <ActionSheet
          visible={visible}
          extra={label}
          aria-label={label}
          actions={entries.map((action, index) => ({
            ...action,
            onClick: () => choose(action),
            text: (
              <button
                type="button"
                ref={index === 0 ? focusFirstAction : undefined}
                disabled={action.disabled}
                className="w-full p-0 border-0 bg-transparent text-inherit cursor-pointer [font:inherit]"
                onClick={(event) => {
                  event.stopPropagation();
                  choose(action);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setVisible(false);
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    choose(action);
                  }
                }}
              >
                {action.text}
              </button>
            ),
          }))}
          styles={{ body: { maxHeight: '75dvh', overflowY: 'auto' } }}
          cancelText="取消"
          destroyOnClose
          onClose={() => setVisible(false)}
          afterClose={afterClose}
        />
      )}
    </>
  );
}
