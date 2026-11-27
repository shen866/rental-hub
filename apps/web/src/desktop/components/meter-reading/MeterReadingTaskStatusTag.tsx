import { Space, Tag, Typography } from 'antd';
import {
  statusTone,
  type MeterReadingTaskDtoReadingStatus,
} from '@rental-hub/api-client';
import { formatMonth } from '../../lib/format';
import {
  billingCountdownText,
  daysUntilBilling,
} from '../../lib/meter-reading';

/** 抄表任务状态展示元信息（分表/总表共用同一套状态语义） */
const TASK_STATUS_META: Record<MeterReadingTaskDtoReadingStatus, string> = {
  MISSING_INITIAL: '缺初始读数',
  OVERDUE: '任务逾期',
  INVALID: '读数异常',
  PENDING: '待抄表',
  READ: '本月已抄',
};

interface MeterReadingTaskStatusTagProps {
  status: MeterReadingTaskDtoReadingStatus;
  /** 该任务的出账日（待抄表/逾期状态展示倒计时用） */
  nextBillingDate?: string | null;
  /** 租约/合同起始日（缺初始读数状态展示缺失月份用） */
  startDate?: string | null;
}

/** 抄表任务状态标签：待抄表追加出账倒计时，缺初始读数追加缺失月份 */
export function MeterReadingTaskStatusTag({
  status,
  nextBillingDate,
  startDate,
}: MeterReadingTaskStatusTagProps) {
  const label = TASK_STATUS_META[status];
  const tag = <Tag color={statusTone(status)}>{label ?? status}</Tag>;
  const secondaryText =
    status === 'PENDING' || status === 'OVERDUE'
      ? billingCountdownText(daysUntilBilling(nextBillingDate))
      : status === 'MISSING_INITIAL' && startDate
        ? `缺少 ${formatMonth(startDate)} 读数`
        : null;
  if (!secondaryText) return tag;
  return (
    <Space size={4}>
      {tag}
      <Typography.Text type="secondary">{secondaryText}</Typography.Text>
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
