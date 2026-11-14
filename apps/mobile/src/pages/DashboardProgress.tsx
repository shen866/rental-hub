import { ProgressBar } from 'antd-mobile';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import { formatMoney, formatPercent } from '../lib/format';

function ProgressLine({
  label,
  text,
  ratio,
}: {
  label: string;
  text: string;
  ratio: number | null;
}) {
  return (
    <div className="dashboard-progress-line">
      <div className="inline-actions">
        <span>{label}</span>
        <span className="metric-label">{text}</span>
      </div>
      {ratio !== null && (
        <ProgressBar percent={Math.round(ratio * 1000) / 10} />
      )}
    </div>
  );
}

/** 工作台收款、出租和空置成本进度。 */
export default function DashboardProgress({
  overview,
  monthCollected,
}: {
  overview?: LedgerOverviewResponseDto;
  monthCollected: number;
}) {
  const receivable = overview?.receivable;
  const payable = overview?.payable;
  const vacancyCost = overview?.vacancyCost;
  const totalRooms = overview?.totalRoomCount ?? 0;
  const occupiedRooms = overview?.occupiedRoomCount ?? 0;
  const collectedRatio =
    receivable != null && receivable > 0
      ? Math.min(1, monthCollected / receivable)
      : null;
  const occupancyRatio = totalRooms > 0 ? occupiedRooms / totalRooms : null;
  const vacancyRatio =
    payable != null && payable > 0 && vacancyCost != null
      ? Math.min(1, vacancyCost / payable)
      : null;

  return (
    <section
      className="dashboard-finance-progress"
      aria-label="收款、出租和成本进度"
    >
      <h3>收款 · 出租 · 成本进度</h3>
      <div className="dashboard-progress-list">
        <ProgressLine
          label="收款进度"
          ratio={collectedRatio}
          text={`已收 ${formatMoney(monthCollected)} / 应收 ${formatMoney(receivable)}`}
        />
        <ProgressLine
          label="出租率"
          ratio={occupancyRatio}
          text={`已租 ${occupiedRooms} / 共 ${totalRooms} 间${occupancyRatio === null ? '' : ` · ${formatPercent(occupancyRatio)}`}`}
        />
        <ProgressLine
          label="空置成本占比"
          ratio={vacancyRatio}
          text={`空置损耗 ${formatMoney(vacancyCost)} / 应付 ${formatMoney(payable)}${vacancyRatio === null ? '' : ` · ${formatPercent(vacancyRatio)}`}`}
        />
      </div>
    </section>
  );
}
