import { clsx } from 'clsx';
/** 保留房间标题和规格两层信息。 */
export function RoomBrief({
  actions,
  title,
  description,
}: {
  actions?: React.ReactNode;
  title: React.ReactNode;
  description: React.ReactNode;
}) {
  return (
    <div
      data-drawer-surface=""
      className={clsx(
        'tw:flex tw:items-center tw:gap-sm',
        'tw:mb-lg tw:p-card-pad',
        'tw:shadow-card tw:bg-unit tw:rounded-card',
        'tw:wrap-anywhere tw:text-inverse',
      )}
    >
      <div className="tw:min-w-0">
        <h2 className="tw:my-0.75 tw:text-total tw:tabular-nums">{title}</h2>
        <small className="tw:block tw:mt-1.5 tw:text-inverse/90 tw:tabular-nums">
          {description}
        </small>
      </div>
      {actions}
    </div>
  );
}
