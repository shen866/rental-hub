import DashboardProgressLine from './DashboardProgressLine';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import { formatMoney, formatPercent } from '../../lib/format';
import dashboardProgressStyles from './DashboardProgress.module.css';

/** 工作台出租率和空置成本占比。 */
export default function DashboardProgress({
  overview,
}: {
  overview?: LedgerOverviewResponseDto;
}) {
  const payable = overview?.payable;
  const vacancyCost = overview?.vacancyCost;
  const totalRooms = overview?.totalRoomCount ?? 0;
  const occupiedRooms = overview?.occupiedRoomCount ?? 0;
  const occupancyRatio = totalRooms > 0 ? occupiedRooms / totalRooms : null;
  const vacancyRatio =
    payable != null && payable > 0 && vacancyCost != null
      ? Math.min(1, vacancyCost / payable)
      : null;

  return (
    <section
      className={dashboardProgressStyles.dashboardFinanceProgress}
      aria-label="出租率和空置成本占比"
    >
      <div className={dashboardProgressStyles.dashboardProgressList}>
        <DashboardProgressLine
          label="出租率"
          ratio={occupancyRatio}
          text={`已租 ${occupiedRooms} / 共 ${totalRooms} 间${occupancyRatio === null ? '' : ` · ${formatPercent(occupancyRatio)}`}`}
        />
        <DashboardProgressLine
          label="空置成本占比"
          ratio={vacancyRatio}
          text={`空置损耗 ${formatMoney(vacancyCost)} / 应付 ${formatMoney(payable)}${vacancyRatio === null ? '' : ` · ${formatPercent(vacancyRatio)}`}`}
        />
      </div>
    </section>
  );
}
