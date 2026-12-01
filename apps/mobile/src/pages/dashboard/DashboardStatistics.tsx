import ActionButton from '../../components/ActionButton';
import { HistogramOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import MonthField from '../../components/MonthField';
import DashboardProgress from './DashboardProgress';
import { formatMoney } from '../../lib/format';
import dashboardStatsStyles from './DashboardStatistics.module.css';
import metricStyles from '../../styles/metric.module.css';

/** 同一统计卡片展示所选月份指标、口径说明及经营进度。 */
export default function DashboardStatistics({
  month,
  onMonthChange,
  data,
  monthCollected,
  pendingAmount,
  canViewLedger,
  canViewBills,
}: {
  month: string;
  onMonthChange: (month: string) => void;
  data?: LedgerOverviewResponseDto;
  monthCollected: number;
  pendingAmount?: number;
  canViewLedger: boolean;
  canViewBills: boolean;
}) {
  const navigate = useNavigate();
  return (
    <section className={dashboardStatsStyles.dashboardFinance}>
      <div className={dashboardStatsStyles.dashboardFinanceHeading}>
        <div>
          <div className={metricStyles.summaryHeroLabel}>
            {canViewLedger ? '经营毛利' : '所选月已收'}
          </div>
          <div className={metricStyles.summaryHeroValue}>
            {canViewLedger
              ? formatMoney(data?.grossProfit)
              : formatMoney(monthCollected)}
          </div>
        </div>
        <MonthField
          variant="inverse"
          value={month}
          onChange={onMonthChange}
          help={
            <section className={dashboardStatsStyles.dashboardPeriodHelp}>
              <h3>月份如何统计？</h3>
              <p>
                所选月份为自然月（每月 1
                日至月末）。应收、应付和经营毛利按计费区间开始日所属月份统计，包含尚未出账的合同计划；跨月计费区间不按天拆分。
              </p>
              <p>
                例如：11 月 15 日至 12 月 14 日的费用计入 11 月应收；若在 12
                月付款，则计入 12
                月已收。起租日决定计费区间，约定交租日决定账单所属账期及到期、逾期状态。
              </p>
              <p>
                已收按实际收款日所属月份统计，可能包含其他账期的收款。当前待收、逾期提示、快捷入口待办角标不受月份筛选影响；出租房间数量反映当前状态。
              </p>
            </section>
          }
        />
      </div>
      <div
        className={`${metricStyles.summaryHeroGrid} ${dashboardStatsStyles.dashboardFinancePrimary}`}
      >
        {canViewLedger && (
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>所选月应收</span>
            <strong className={metricStyles.metricValue}>
              {formatMoney(data?.receivable)}
            </strong>
          </div>
        )}
        {canViewLedger && (
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>所选月已收</span>
            <strong className={metricStyles.metricValue}>
              {formatMoney(data?.received ?? monthCollected)}
            </strong>
          </div>
        )}
        {canViewLedger && (
          <>
            <div className={metricStyles.metric}>
              <span>所选月实付</span>
              <strong>{formatMoney(data?.paid)}</strong>
            </div>
            <div className={metricStyles.metric}>
              <span>本账期剩余待收</span>
              <strong>{formatMoney(data?.remaining)}</strong>
            </div>
          </>
        )}
        {canViewBills && (
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>当前待收</span>
            <strong className={metricStyles.metricValue}>
              {formatMoney(pendingAmount)}
            </strong>
          </div>
        )}
      </div>
      {canViewLedger && (
        <details className={dashboardStatsStyles.details}>
          <summary>经营明细</summary>
          <div className={dashboardStatsStyles.dashboardMoreMetrics}>
            <div className={metricStyles.summaryHeroGrid}>
              <div className={metricStyles.metric}>
                <span className={metricStyles.metricLabel}>所选月应付</span>
                <strong className={metricStyles.metricValue}>
                  {formatMoney(data?.payable)}
                </strong>
              </div>
              <div className={metricStyles.metric}>
                <span className={metricStyles.metricLabel}>出租房间</span>
                <strong className={metricStyles.metricValue}>
                  {`${data?.occupiedRoomCount ?? 0}/${data?.totalRoomCount ?? 0}`}
                </strong>
              </div>
              <div className={metricStyles.metric}>
                <span className={metricStyles.metricLabel}>空置成本</span>
                <strong className={metricStyles.metricValue}>
                  {formatMoney(data?.vacancyCost)}
                </strong>
              </div>
              <div className={metricStyles.metric}>
                <span className={metricStyles.metricLabel}>水电差价</span>
                <strong className={metricStyles.metricValue}>
                  {formatMoney(data?.utilityDiff)}
                </strong>
              </div>
            </div>
          </div>
          <DashboardProgress overview={data} />
          <ActionButton
            icon={<HistogramOutline />}
            className={dashboardStatsStyles.dashboardOperationsEntry}
            block
            color="primary"
            fill="outline"
            style={{
              '--text-color': '#fff',
              '--border-color': 'rgba(255, 255, 255, 0.6)',
              '--background-color': 'rgba(255, 255, 255, 0.12)',
            }}
            onClick={() =>
              void navigate(`/apartment-operations?period=${month}`)
            }
          >
            各公寓经营明细
          </ActionButton>
        </details>
      )}
    </section>
  );
}
