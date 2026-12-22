import { clsx } from 'clsx';
/** 接收已格式化的指标，未授权和缺失值显示占位符。 */
export function LeaseAmounts({
  monthlyRent,
  deposit,
  outstanding,
}: {
  monthlyRent?: string;
  deposit?: string;
  outstanding?: string;
}) {
  const amounts = {
    月租金: monthlyRent,
    持有押金: deposit,
    待收金额: outstanding,
  };
  return (
    <div className="tw:mt-lg tw:grid tw:grid-cols-3 tw:text-center tw:divide-x tw:divide-inverse/20">
      {Object.entries(amounts).map(([label, amount]) => (
        <div key={label}>
          <small className="tw:text-inverse/85">{label}</small>
          <strong
            className={clsx(
              'tw:block',
              'tw:mt-0.75',
              'tw:text-[clamp(--spacing(3.5),4vw,--spacing(4.5))] tw:leading-[1.25] tw:tracking-section',
            )}
          >
            {amount ?? '—'}
          </strong>
        </div>
      ))}
    </div>
  );
}
