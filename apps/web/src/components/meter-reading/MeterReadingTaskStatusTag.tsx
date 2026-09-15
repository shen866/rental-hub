import { Space, Typography } from 'antd';
import type { MeterReadingRoomDtoReadingStatus } from '@rental-hub/api-client';
import {
  billingCountdownText,
  daysUntilBilling,
} from '../../lib/meter-reading';
import StatusTag, { type StatusTone } from '../StatusTag';

/** 抄表任务状态展示元信息（分表/总表共用同一套状态语义） */
const TASK_STATUS_META: Record<
  MeterReadingRoomDtoReadingStatus,
  { label: string; tone: StatusTone }
> = {
  MISSING_INITIAL: { label: '缺初始读数', tone: 'red' },
  OVERDUE: { label: '任务逾期', tone: 'red' },
  PENDING: { label: '待抄表', tone: 'amber' },
  READ: { label: '本月已抄', tone: 'green' },
};

interface MeterReadingTaskStatusTagProps {
  status: MeterReadingRoomDtoReadingStatus;
  /** 下次出账日（待抄表状态展示倒计时天数用） */
  nextBillingDate?: string | null;
}

/** 抄表任务状态标签：待抄表追加出账倒计时，其余状态只显示标签 */
export function MeterReadingTaskStatusTag({
  status,
  nextBillingDate,
}: MeterReadingTaskStatusTagProps) {
  const meta = TASK_STATUS_META[status];
  if (!meta) return <StatusTag>{status}</StatusTag>;
  if (status !== 'PENDING')
    return <StatusTag tone={meta.tone}>{meta.label}</StatusTag>;
  return (
    <Space size={4}>
      <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
      <Typography.Text type="secondary">
        {billingCountdownText(daysUntilBilling(nextBillingDate))}
      </Typography.Text>
    </Space>
  );
}

interface BillingCountdownCellProps {
  /** 下次出账日（缺失时显示 -） */
  nextBillingDate?: string | null;
}

/** 出账倒计时单元格：距下次出账的天数文案 */
export function BillingCountdownCell({
  nextBillingDate,
}: BillingCountdownCellProps) {
  return (
    <>
      {nextBillingDate
        ? billingCountdownText(daysUntilBilling(nextBillingDate))
        : '-'}
    </>
  );
}
