import { Tag } from 'antd-mobile';
import statusStyles from './StatusTag.module.css';

type StatusTagProps = {
  status: string;
  label: string;
  className?: string;
};

const colors: Record<
  string,
  'default' | 'primary' | 'success' | 'warning' | 'danger'
> = {
  DRAFT: 'default',
  OPERATING: 'success',
  TERMINATED: 'default',
  VACANT: 'primary',
  OCCUPIED: 'success',
  PREPARING: 'warning',
  PENDING_START: 'default',
  EXITED: 'default',
  PENDING: 'warning',
  UNVERIFIED: 'warning',
  UNPAID: 'primary',
  PARTIAL: 'warning',
  REFUND_PENDING: 'danger',
  PAID: 'success',
  VOID: 'default',
  WRITTEN_OFF: 'default',
  ACTIVE: 'success',
  PENDING_PAYMENT: 'warning',
  TERMINATING: 'danger',
  EXPIRED: 'warning',
  INSPECTED: 'warning',
  SETTLED: 'success',
  REPORTED: 'warning',
  ASSIGNED: 'primary',
  PLANNED: 'warning',
  IN_PROGRESS: 'primary',
  COMPLETED: 'success',
};

export default function StatusTag({
  status,
  label,
  className = '',
}: StatusTagProps) {
  return (
    <Tag
      className={`${statusStyles.statusTag} ${className}`}
      color={colors[status] ?? 'default'}
      fill="outline"
    >
      {label}
    </Tag>
  );
}
