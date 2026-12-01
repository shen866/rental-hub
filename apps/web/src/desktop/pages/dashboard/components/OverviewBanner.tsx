import {
  FallOutlined,
  HomeOutlined,
  RiseOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import type {
  LedgerOverviewResponseDto,
  OverdueSummaryResponseDto,
} from '@rental-hub/api-client';
import { formatAmount, formatPercent } from '../../../lib/format';

interface OverviewBannerProps {
  overview: LedgerOverviewResponseDto | null;
  /** 本月实收（按实收时间归集） */
  monthCollected?: number;
  /** 本月待收 */
  pendingTotal?: number;
  overdueSummary: OverdueSummaryResponseDto | null;
}

interface HeroStatDef {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  /** 负值/警示着色 */
  neg?: boolean;
  /** 收益着色（绿） */
  gain?: boolean;
}

function HeroStat({ label, value, sub, neg, gain }: HeroStatDef) {
  return (
    <div className="ux-hstat">
      <span className="l">{label}</span>
      <span className={`v${neg ? ' neg' : ''}${gain ? ' gain' : ''}`}>
        {value}
      </span>
      {sub && <span className="s">{sub}</span>}
    </div>
  );
}

function HeroGroup({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="h-group">
      <div className="g-title">
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

/**
 * 经营概览横幅：本月净利 headline + 收入 / 成本 / 资产三组核心指标。
 * 成本侧展示应付、空置成本、水电差价，补足工作台缺失的成本视角。
 */
export default function OverviewBanner({
  overview,
  monthCollected,
  pendingTotal,
  overdueSummary,
}: OverviewBannerProps) {
  const receivable = overview?.receivable;
  const grossProfit = overview?.grossProfit;
  const payable = overview?.payable;
  const vacancyCost = overview?.vacancyCost;
  const vacancyDays = overview?.vacancyDays ?? 0;
  const utilityDiff = overview?.utilityDiff;
  const feeIncome = overview?.feeIncome ?? 0;
  const expectedReceivable = overview?.expectedReceivable ?? 0;

  const collectedRate =
    monthCollected != null && receivable != null && receivable > 0
      ? Math.min(1, monthCollected / receivable)
      : null;
  const grossMargin =
    receivable != null && receivable > 0
      ? (grossProfit ?? 0) / receivable
      : null;
  const vacancyRatio =
    payable != null && payable > 0 ? (vacancyCost ?? 0) / payable : null;
  const totalRooms = overview?.totalRoomCount ?? 0;
  const occupiedRooms = overview?.occupiedRoomCount ?? 0;
  const vacancyRooms = totalRooms - occupiedRooms;
  const effectiveLeaseCount = (overview?.rows ?? []).reduce(
    (sum, row) => sum + (row.effectiveLeaseCount ?? 0),
    0,
  );

  const profitNeg = grossProfit !== undefined && grossProfit < 0;

  return (
    <section className="ux-hero" aria-label="经营概览">
      <div className="h-lead">
        <div className="h-period">{overview?.period ?? ''} 经营概览</div>
        <div className="h-label">所选月经营毛利</div>
        <div className={`h-value${profitNeg ? ' neg' : ''}`}>
          {grossProfit !== undefined ? formatAmount(grossProfit) : '-'}
          {profitNeg ? <FallOutlined /> : <RiseOutlined />}
        </div>
        <div className="h-sub">
          {grossMargin !== null
            ? `毛利率 ${formatPercent(grossMargin)} · 应收 − 核销损失 − 应付`
            : '应收 − 核销损失 − 应付'}
        </div>
      </div>

      <div className="h-groups">
        <HeroGroup title="收入" icon={<RiseOutlined />}>
          <HeroStat
            label="本月应收"
            value={receivable !== undefined ? formatAmount(receivable) : '-'}
            sub={`含预期 ${formatAmount(expectedReceivable)} · 覆盖 ${effectiveLeaseCount} 个生效租约`}
          />
          <HeroStat
            label="附加费收入"
            value={formatAmount(feeIncome)}
            sub="按成本价收水电时的固定收益"
            gain={feeIncome > 0}
          />
          <HeroStat
            label="本月已收"
            value={formatAmount(overview?.received ?? monthCollected)}
            sub={
              collectedRate !== null
                ? `收款率 ${formatPercent(collectedRate)}`
                : undefined
            }
            gain
          />
          <HeroStat label="所选月实付" value={formatAmount(overview?.paid)} />
          <HeroStat
            label="本账期剩余待收"
            value={formatAmount(overview?.remaining)}
          />
          <HeroStat
            label="当前待收"
            value={formatAmount(pendingTotal)}
            sub={
              overdueSummary
                ? `含逾期 ${formatAmount(overdueSummary.totalAmount ?? 0)}`
                : undefined
            }
            neg={pendingTotal != null && pendingTotal > 0}
          />
        </HeroGroup>

        <HeroGroup title="成本" icon={<WalletOutlined />}>
          <HeroStat
            label="本月应付"
            value={payable !== undefined ? formatAmount(payable) : '-'}
            sub="付房东合计"
            neg={payable !== undefined && payable > 0}
          />
          <HeroStat
            label="空置成本"
            value={vacancyCost !== undefined ? formatAmount(vacancyCost) : '-'}
            sub={`${vacancyDays} 个单元空置日${
              vacancyRatio !== null
                ? ` · 占应付 ${formatPercent(vacancyRatio)}`
                : ''
            }`}
          />
          <HeroStat
            label="水电差价"
            value={
              utilityDiff !== undefined
                ? `${utilityDiff >= 0 ? '+' : ''}${formatAmount(utilityDiff)}`
                : '-'
            }
            sub="租客水电收入 − 上游水电成本"
            gain={(utilityDiff ?? 0) >= 0}
            neg={(utilityDiff ?? 0) < 0}
          />
        </HeroGroup>

        <HeroGroup title="资产" icon={<HomeOutlined />}>
          <HeroStat
            label="押金净头寸"
            value={
              overview?.depositNetPosition !== undefined
                ? formatAmount(overview.depositNetPosition)
                : '-'
            }
            sub="租客押金 − 房东押金"
          />
          <HeroStat
            label="出租率"
            value={
              totalRooms > 0 ? formatPercent(occupiedRooms / totalRooms) : '-'
            }
            sub={`空置 ${vacancyRooms} / 共 ${totalRooms} 间`}
          />
          <HeroStat
            label="空置房间"
            value={vacancyRooms}
            sub={`可租 ${totalRooms} 间`}
          />
        </HeroGroup>
      </div>
    </section>
  );
}
