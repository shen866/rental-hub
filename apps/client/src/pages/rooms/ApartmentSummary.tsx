import { clsx } from 'clsx';
import { betweenClasses } from '../../components/ui/styles';
import { Icon } from '../../components/ui';

/**
 * 公寓摘要。在详情中核对规模和出租情况。
 * place 描述位置，total、vacant、occupied 分别传总数、空置数和在租数。
 * 出租率仅计入实际占用的房间，筹备及退出的房间不计入在租数。
 *
 * @example
 * ```tsx
 * <ApartmentSummary place={place} total={total} vacant={vacant} occupied={occupied} />
 * ```
 */
export function ApartmentSummary({
  actions,
  place,
  total,
  vacant,
  occupied,
  floors,
}: {
  actions?: React.ReactNode;
  place: string;
  total: number;
  vacant: number;
  occupied: number;
  floors?: number;
}) {
  const percent = total ? ((occupied / total) * 100).toFixed(1) + '%' : '—';
  return (
    <div data-drawer-surface="" className={aptSummaryStyle}>
      <div className="tw:flex tw:gap-1.25 tw:items-center tw:font-semibold tw:wrap-anywhere">
        <Icon className="tw:flex-none tw:text-inverse" name="Location" />
        <span>{place}</span>
        {actions}
      </div>
      <div
        className={clsx(
          betweenClasses,
          'tw:mt-md tw:mx-0 tw:mb-sm tw:text-caption tw:text-on-apartment',
        )}
      >
        <span>
          {floors !== undefined && floors + ' 个楼层 · '}共 {total} 间
        </span>
        <b className="tw:text-text">出租率 {percent}</b>
      </div>
      <div className="tw:h-1.5 tw:bg-matrix-free tw:rounded-meter tw:overflow-hidden">
        <i
          className="tw:block tw:bg-matrix-rent tw:h-full"
          style={{ width: total ? percent : 0 }}
        />
      </div>
      <div className="tw:mt-lg tw:grid tw:grid-cols-3 tw:text-center">
        {['总房间', '在租', '空置'].map((label, i) => (
          <div className="tw:group tw:not-first:divider-l" key={label}>
            <small className="tw:text-on-apartment">{label}</small>
            <strong className="tw:block tw:text-stat tw:leading-[1.25] tw:mt-0.75 tw:group-last:text-inverse">
              {[total, occupied, vacant][i]}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}
const aptSummaryStyle = clsx(
  'tw:bg-apt tw:rounded-card tw:shadow-card tw:[--text:var(--inverse)]',
  'tw:[--divider:var(--banner-line)] tw:[--secondary:var(--on-banner)]',
  'tw:p-card-pad',
  'tw:text-inverse',
);
