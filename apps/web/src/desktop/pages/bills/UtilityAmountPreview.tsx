import type { UtilityUsagePreview } from '../../lib/meter-reading';
import { formatAmount } from '../../lib/format';

/** 水电读数补录的实时金额预览（读数 × 单价；本期小于上期按 0 元红字提示） */
export default function UtilityAmountPreview({
  preview,
}: {
  preview: UtilityUsagePreview;
}) {
  const { waterUsage, waterAmount, powerUsage, powerAmount } = preview;
  if (waterAmount === null && powerAmount === null) return null;
  return (
    <div className="ux-note" style={{ marginTop: 12 }}>
      {waterAmount !== null && (
        <div
          style={{
            color:
              waterUsage != null && waterUsage < 0
                ? 'var(--danger)'
                : undefined,
          }}
        >
          水费：
          {formatAmount(waterUsage != null && waterUsage < 0 ? 0 : waterAmount)}
          {waterUsage != null && waterUsage < 0 && '（本期读数小于上期）'}
        </div>
      )}
      {powerAmount !== null && (
        <div
          style={{
            color:
              powerUsage != null && powerUsage < 0
                ? 'var(--danger)'
                : undefined,
          }}
        >
          电费：
          {formatAmount(powerUsage != null && powerUsage < 0 ? 0 : powerAmount)}
          {powerUsage != null && powerUsage < 0 && '（本期读数小于上期）'}
        </div>
      )}
    </div>
  );
}
