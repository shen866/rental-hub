import { useState } from 'react';
import { Button, Tooltip } from 'antd';
import { ProfileOutlined } from '@ant-design/icons';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import { StatCard } from '../../../components';
import { formatPercent } from '../../../lib/format';
import ExpenseSummaryDrawer from './ExpenseSummaryDrawer';

interface SummaryStatsProps {
  overview: LedgerOverviewResponseDto | null;
  /** 当前账期（YYYY-MM），支出详情抽屉按此账期查询 */
  period: string;
}

/**
 * 汇总统计：名下所有公寓在当前账期的收入（应收）/ 支出（应付）/ 利润（毛利）
 * 及入住率、水电差价、空置成本等辅助指标
 */
export default function SummaryStats({ overview, period }: SummaryStatsProps) {
  const [expenseDetailOpen, setExpenseDetailOpen] = useState(false);
  const vacancyCount =
    (overview?.totalRoomCount ?? 0) - (overview?.occupiedRoomCount ?? 0);
  // overview 顶层无入住率字段，由房间数计算
  const occupancy =
    overview && overview.totalRoomCount > 0
      ? overview.occupiedRoomCount / overview.totalRoomCount
      : null;
  const marginRate =
    overview && overview.receivable > 0
      ? overview.grossProfit / overview.receivable
      : null;

  return (
    <div className="ux-kpi-grid">
      <StatCard
        title="收入（应收）"
        amount
        value={overview?.receivable}
        sub={`覆盖 ${overview?.apartmentCount ?? 0} 个公寓`}
      />
      <StatCard
        title="支出（应付）"
        amount
        value={overview?.payable}
        sub="拿房租金及运营成本"
        extra={
          <Tooltip title="支出详情">
            <Button
              type="text"
              size="small"
              icon={<ProfileOutlined />}
              onClick={() => setExpenseDetailOpen(true)}
              aria-label="支出详情"
            />
          </Tooltip>
        }
      />
      <StatCard
        title="利润（毛利）"
        amount
        tone={overview && overview.grossProfit < 0 ? 'red' : 'green'}
        value={overview?.grossProfit}
        sub={marginRate === null ? '-' : `毛利率 ${formatPercent(marginRate)}`}
      />
      <StatCard
        title="入住率"
        small
        value={occupancy === null ? '-' : formatPercent(occupancy)}
        sub={`空置 ${vacancyCount} / 共 ${overview?.totalRoomCount ?? 0} 间`}
      />
      <StatCard
        title="水电差价"
        amount
        value={overview?.utilityDiff}
        sub="分表费用 − 总表费用"
      />
      <StatCard
        title="空置成本"
        amount
        value={overview?.vacancyCost}
        sub="空置房间摊占的整租租金"
      />
      <ExpenseSummaryDrawer
        open={expenseDetailOpen}
        onClose={() => setExpenseDetailOpen(false)}
        period={period}
      />
    </div>
  );
}
