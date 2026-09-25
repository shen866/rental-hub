import type { ReactNode } from 'react';
import { formatAmount } from '../lib/format';

export type StatTone = 'red' | 'green' | 'plain';

interface StatCardProps {
  title: string;
  value: ReactNode;
  /** 数值是否为金额（渲染为千分位格式） */
  amount?: boolean;
  /** 数值着色 */
  tone?: StatTone;
  /** 数值是否为小字号（如百分比） */
  small?: boolean;
  /** 底部说明 */
  sub?: ReactNode;
  /** 标题右侧附加操作区（如图标按钮） */
  extra?: ReactNode;
}

const TONE_CLASS: Record<StatTone, string> = {
  red: 'red',
  green: 'green',
  plain: '',
};

/** 指标卡（KPI）：标题 + 大数字 + 着色 + 说明，用于工作台统计、押金台账等 */
export default function StatCard({
  title,
  value,
  amount = false,
  tone = 'plain',
  small = false,
  sub,
  extra,
}: StatCardProps) {
  const display =
    value === undefined || value === null || value === ''
      ? '-'
      : amount
        ? formatAmount(Number(value))
        : value;
  return (
    <div className="ux-kpi">
      <div
        className="k-label"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <span>{title}</span>
        {extra}
      </div>
      <div
        className={`k-value${small ? ' sm' : ''}${
          TONE_CLASS[tone] ? ` ${TONE_CLASS[tone]}` : ''
        }`}
      >
        {display}
      </div>
      {sub && <div className="k-sub">{sub}</div>}
    </div>
  );
}
