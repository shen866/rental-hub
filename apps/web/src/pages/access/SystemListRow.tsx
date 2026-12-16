import { useRef, type ReactNode } from 'react';
import { SwipeAction, type SwipeActionProps } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import ActionCard from '../../components/ActionCard';

/** 操作后让弹层将焦点还给详情入口，避免聚焦已收起的侧滑按钮再次展开。 */
export default function SystemListRow({
  label,
  actions,
  onView,
  children,
}: {
  label: string;
  actions: NonNullable<SwipeActionProps['rightActions']>;
  onView: () => void;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const content = (
    <ActionCard
      className="[--adm-card-padding-inline:0]"
      bodyClassName="continuous-list-padded flex items-center gap-2 select-none"
      aria-label={label}
      aria-haspopup="dialog"
      onView={onView}
    >
      {children}
      <RightOutline className="shrink-0 text-muted" aria-hidden="true" />
    </ActionCard>
  );
  function focusRow() {
    row.current
      ?.querySelector<HTMLElement>('[role="button"]')
      ?.focus({ preventScroll: true });
  }
  return (
    <div className="continuous-list-row" ref={row}>
      {actions.length ? (
        <SwipeAction rightActions={actions} onAction={focusRow}>
          {content}
        </SwipeAction>
      ) : (
        content
      )}
    </div>
  );
}
