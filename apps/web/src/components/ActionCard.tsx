import { ActionSheet, Card, type ActionSheetProps } from 'antd-mobile';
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

/** 整卡打开操作面板，选中操作后等待面板退场再打开详情或下一层。 */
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
  const hasActions = entries.length > 0;

  function open() {
    if (hasActions) setVisible(true);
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

  if (!hasActions && !onOpen) return <Card {...cardProps} />;

  return (
    <>
      <div
        ref={trigger}
        aria-label={label}
        aria-haspopup={hasPopup ?? 'dialog'}
        aria-expanded={hasActions ? visible : undefined}
        className="block h-full rounded-ui-card cursor-pointer focus-visible:[outline:2px_solid_var(--adm-color-primary)]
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
        <Card {...cardProps} />
      </div>
      {hasActions && (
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
