import { clsx } from 'clsx';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Drawer } from '@rental-hub/ui';

const iconStyle = clsx(
  'tw:size-hit',
  'tw:rounded-full tw:bg-inverse/15',
  'tw:text-inverse',
  'tw:hover:bg-inverse/30',
  'tw:focus-visible:outline-2 tw:focus-visible:outline-inverse',
);

/**
 * 摘要操作。查看和编辑入口放在 DetailSummary 的 actions 中。
 * view 传函数时打开已有详情流程；传 ReactNode 时在独立抽屉中展示只读内容。
 *
 * @example
 * ```tsx
 * <SummaryActions name="房间" view={openRoom} edit={editRoom} />
 * ```
 */
export function SummaryActions({
  name,
  view,
  edit,
  editLabel = '编辑' + name,
}: {
  name: string;
  view: ReactNode | (() => void);
  edit?: () => void;
  editLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!view && !edit) return null;
  return (
    <div className="tw:flex tw:shrink-0 tw:items-center tw:gap-1.5 tw:ml-auto">
      {view && (
        <Button
          appearance="plain"
          className={iconStyle}
          label={'查看' + name}
          icon="Visit"
          iconSize={19}
          onClick={typeof view === 'function' ? view : () => setOpen(true)}
        />
      )}
      {edit && (
        <Button
          appearance="plain"
          className={iconStyle}
          label={editLabel}
          icon="EditS"
          iconSize={19}
          onClick={edit}
        />
      )}
      {open &&
        view &&
        typeof view !== 'function' &&
        createPortal(
          <Drawer title={name + '详情'} onClose={() => setOpen(false)}>
            {view}
          </Drawer>,
          document.body,
        )}
    </div>
  );
}
