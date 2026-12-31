import type { SystemRoleDto } from '@rental-hub/api-client';
import { useRef, useEffect } from 'react';
import { Button, Card, Icon, Tag } from '../../components/ui';

const dragThresholdPx = 6;
const revealDistancePx = 28;
const actionStyle =
  'tw:flex tw:rounded-none tw:w-16 tw:shrink-0 tw:flex-col tw:items-center tw:justify-center tw:gap-xs tw:text-label';

/** 原生横向滚动处理滑动与吸附，纵向手势仍交给抽屉。 */
export function RoleRow({
  role,
  active,
  activate,
  view,
  edit,
  remove,
  busy,
}: {
  role: SystemRoleDto;
  active: boolean;
  activate: (id: string | null) => void;
  view: () => void;
  edit?: () => void;
  remove?: () => void;
  busy: boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) strip.current?.scrollTo({ left: 0, behavior: 'instant' });
  }, [active]);
  const actionable = edit || remove;
  const drag = useRef<{
    start: number;
    left: number;
    pointer: number;
    moving: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  function slide(open: boolean) {
    const el = strip.current;
    el.scrollTo({ left: open ? el.scrollWidth : 0 });
  }
  function finish(pointer: number, cancelled = false) {
    const gesture = drag.current;
    if (!gesture || gesture.pointer !== pointer) return;
    drag.current = null;
    if (!gesture.moving) return;
    const el = strip.current;
    const distance = el.scrollLeft - gesture.left;
    const open =
      cancelled || Math.abs(distance) < revealDistancePx
        ? gesture.left > 0
        : distance > 0;
    el.style.removeProperty('scroll-snap-type');
    slide(open);
  }
  return (
    <Card flush className="tw:[--card-x:0px] tw:overflow-hidden">
      <div
        ref={strip}
        className="tw:flex tw:select-none tw:snap-x tw:snap-mandatory tw:overflow-x-auto tw:overscroll-x-contain tw:[scrollbar-width:none] tw:motion-safe:scroll-smooth"
        onPointerDown={(e) => {
          suppressClick.current = false;
          if (
            !actionable ||
            e.pointerType === 'touch' ||
            !e.isPrimary ||
            e.button !== 0
          )
            return;
          drag.current = {
            start: e.clientX,
            left: e.currentTarget.scrollLeft,
            pointer: e.pointerId,
            moving: false,
          };
        }}
        onPointerMove={(e) => {
          const gesture = drag.current;
          if (!gesture || gesture.pointer !== e.pointerId || !(e.buttons & 1))
            return;
          const delta = gesture.start - e.clientX;
          const el = e.currentTarget;
          if (!gesture.moving) {
            if (Math.abs(delta) < dragThresholdPx) return;
            gesture.moving = true;
            suppressClick.current = true;
            el.setPointerCapture(e.pointerId);
            el.style.scrollSnapType = 'none';
          }
          el.scrollTo({ left: gesture.left + delta, behavior: 'instant' });
        }}
        onPointerUp={(e) => finish(e.pointerId)}
        onPointerCancel={(e) => finish(e.pointerId, true)}
        onLostPointerCapture={(e) => finish(e.pointerId, true)}
        onClickCapture={(e) => {
          if (suppressClick.current && e.detail > 0) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollLeft > 0 && !active) activate(role.id);
          else if (el.scrollLeft <= 0 && active) activate(null);
        }}
      >
        <div className="tw:flex tw:w-full tw:shrink-0 tw:snap-start tw:items-center">
          <Button
            appearance="plain"
            className="tw:flex tw:focus-visible:-outline-offset-4 tw:min-w-0 tw:flex-1 tw:items-center tw:gap-sm tw:p-card-pad tw:text-left tw:text-text"
            aria-expanded={actionable ? active : undefined}
            aria-keyshortcuts={actionable ? 'ArrowLeft ArrowRight' : undefined}
            onKeyDown={(e) => {
              if (
                actionable &&
                (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
              ) {
                e.preventDefault();
                slide(e.key === 'ArrowLeft');
              }
            }}
            onClick={active ? () => slide(false) : view}
          >
            <span className="tw:grid tw:size-10 tw:shrink-0 tw:place-items-center tw:rounded-control tw:bg-selected tw:text-accent">
              <Icon name="Role" size={21} />
            </span>
            <span className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
              <strong className="tw:block tw:text-body-size">
                {role.name} · {role.assigned} 人
              </strong>
              <span className="tw:mt-xs tw:block tw:text-caption tw:text-secondary">
                {role.permissions.length} 项权限
                {role.description && ' · ' + role.description}
              </span>
            </span>
            <Tag compact tone={role.enabled ? 'success' : 'neutral'}>
              {role.enabled ? '启用中' : '已停用'}
            </Tag>
          </Button>
        </div>
        {actionable && (
          <div
            aria-hidden={!active}
            inert={!active}
            className="tw:flex tw:shrink-0 tw:snap-end"
          >
            {edit && (
              <Button
                appearance="plain"
                aria-label="编辑角色"
                className={actionStyle + ' tw:bg-selected tw:text-accent'}
                onClick={edit}
              >
                <Icon name="EditS" size={20} />
                编辑
              </Button>
            )}
            {remove && (
              <Button
                appearance="plain"
                aria-label="删除角色"
                tone="danger"
                className={actionStyle}
                disabled={busy}
                onClick={remove}
              >
                <Icon name="Trash" size={20} />
                删除
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
