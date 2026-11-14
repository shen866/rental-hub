import { Tag } from 'antd-mobile';

const colors: Record<
  string,
  'default' | 'primary' | 'success' | 'warning' | 'danger'
> = {
  DRAFT: 'default',
  PENDING_DELIVERY: 'warning',
  DELIVERY_OVERDUE: 'danger',
  DELIVERED: 'success',
  TERMINATED: 'default',
  VACANT: 'primary',
  OCCUPIED: 'success',
  PREPARING: 'warning',
  RENOVATING: 'warning',
  RESERVED: 'warning',
  PENDING_HANDOVER: 'default',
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
};

export default function StatusTag({
  status,
  label,
}: {
  status: string;
  label: string;
}) {
  return (
    <Tag
      className="status-tag"
      color={colors[status] ?? 'default'}
      fill="outline"
    >
      {label}
    </Tag>
  );
}
