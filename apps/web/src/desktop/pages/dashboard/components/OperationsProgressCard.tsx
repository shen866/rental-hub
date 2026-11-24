import { Progress } from 'antd';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import { PageCard } from '../../../components';
import { formatAmount, formatPercent } from '../../../lib/format';

interface OperationsProgressCardProps {
  overview: LedgerOverviewResponseDto | null;
  /** 本月实收（按实收时间归集） */
  monthCollected?: number;
}

interface ProgressRowProps {
  label: string;
  /** 0-1 之间；null 时不渲染进度条 */
  ratio: number | null;
  text: string;
  strokeColor: string;
}

function ProgressRow({ label, ratio, text, strokeColor }: ProgressRowProps) {
  return (
    <div className="ux-prog-row">
      <div className="p-head">
        <span className="p-label">{label}</span>
        <span className="p-text">{text}</span>
      </div>
      {ratio !== null && (
        <Progress
          percent={Math.round(ratio * 1000) / 10}
          showInfo={false}
          strokeColor={strokeColor}
        />
      )}
    </div>
  );
}

/** 收款 · 出租 · 成本进度：把横幅里的关键比率可视化，一眼看到缺口 */
export default function OperationsProgressCard({
  overview,
  monthCollected,
}: OperationsProgressCardProps) {
  const receivable = overview?.receivable;
  const payable = overview?.payable;
  const vacancyCost = overview?.vacancyCost;
  const totalRooms = overview?.totalRoomCount ?? 0;
  const occupiedRooms = overview?.occupiedRoomCount ?? 0;

  const collectedRatio =
    monthCollected != null && receivable != null && receivable > 0
      ? Math.min(1, monthCollected / receivable)
      : null;
  const occupancyRatio = totalRooms > 0 ? occupiedRooms / totalRooms : null;
  const vacancyRatio =
    payable != null && payable > 0 && vacancyCost !== undefined
      ? Math.min(1, vacancyCost / payable)
      : null;

  return (
    <PageCard title="收款 · 出租 · 成本进度">
      <div className="ux-prog-list">
        <ProgressRow
          label="收款进度"
          ratio={collectedRatio}
          text={`已收 ${formatAmount(monthCollected)} / 应收 ${
            receivable !== undefined ? formatAmount(receivable) : '-'
          }`}
          strokeColor="var(--primary)"
        />
        <ProgressRow
          label="出租率"
          ratio={occupancyRatio}
          text={`已租 ${occupiedRooms} / 共 ${totalRooms} 间${
            occupancyRatio !== null ? ` · ${formatPercent(occupancyRatio)}` : ''
          }`}
          strokeColor="var(--success)"
        />
        <ProgressRow
          label="空置成本占比"
          ratio={vacancyRatio}
          text={`空置损耗 ${
            vacancyCost !== undefined ? formatAmount(vacancyCost) : '-'
          } / 应付 ${payable !== undefined ? formatAmount(payable) : '-'}${
            vacancyRatio !== null ? ` · ${formatPercent(vacancyRatio)}` : ''
          }`}
          strokeColor="var(--warn)"
        />
      </div>
    </PageCard>
  );
}
