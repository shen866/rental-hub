import { Space } from 'antd-mobile';
import type {
  DepositStatus,
  LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { leaseStatusLabels, rentCycleLabels } from '../../lib/labels';
import { formatDate, formatMoney } from '../../lib/format';

const depositStatusLabels: Record<DepositStatus, string> = {
  UNPAID: '未收',
  PARTIAL: '部分收付',
  PAID: '已收付',
  REFUNDED: '已退还',
  DEDUCTED: '已抵扣',
};

/** 合同资料、完整条款与附加费集中展示，房租押金仅附收付状态。 */
export default function LeaseContractInfoSection({
  lease,
}: {
  lease: LeaseDetailResponseDto;
}) {
  const roomDeposit = lease.deposits.find((deposit) => deposit.type === 'ROOM');
  const signedEndDate =
    lease.signedEndDate ?? lease.originalEndDate ?? lease.endDate;
  const isAutoRenewing = lease.status === 'RENEWING' && lease.endDate === null;
  return (
    <Section
      title="合同信息"
      extra={
        <StatusTag
          status={lease.status}
          label={leaseStatusLabels[lease.status]}
        />
      }
    >
      <DescriptionList
        items={[
          { label: '租约编号', value: lease.ref },
          {
            label: '租客',
            value: `${lease.tenant?.name ?? '—'} ${lease.tenant?.phone ?? ''}`,
          },
          {
            label: '房间',
            value: `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''}`,
          },
          {
            label: '租期',
            value: `${formatDate(lease.startDate)} 至 ${signedEndDate ? formatDate(signedEndDate) : '不定期'}`,
          },
          {
            label: '付款周期',
            value: rentCycleLabels[lease.rentCycle] ?? lease.rentCycle,
          },
          { label: '每期租金', value: formatMoney(lease.rentAmount) },
          { label: '每月付款日', value: `${lease.paymentDay} 日` },
          {
            label: '房租押金',
            value: (
              <Space wrap align="center">
                <span>{formatMoney(lease.depositAmount)}</span>
                <StatusTag
                  status={roomDeposit?.status ?? 'UNVERIFIED'}
                  label={
                    roomDeposit
                      ? depositStatusLabels[roomDeposit.status]
                      : '未记录'
                  }
                />
              </Space>
            ),
          },
          {
            label: '水费 / 电费单价',
            value: `${formatMoney(lease.waterUnitPrice)} / ${formatMoney(lease.powerUnitPrice)}`,
          },
          {
            label: '自动续租',
            value: (
              <Space wrap align="center">
                <span>{lease.autoRenew ? '开启' : '关闭'}</span>
                {isAutoRenewing && (
                  <StatusTag status="RENEWING" label="自动续期中" />
                )}
              </Space>
            ),
          },
          ...(lease.terminatedAt
            ? [{ label: '退租时间', value: formatDate(lease.terminatedAt) }]
            : []),
          { label: '备注', value: lease.note || '—' },
        ]}
      />
      {lease.fees.length > 0 && (
        <div>
          <h3>附加费</h3>
          <div className="record-list">
            {lease.fees.map((fee) => (
              <div className="record-row record-row-main" key={fee.id}>
                <span>{fee.name}</span>
                <strong>{formatMoney(fee.amount)} / 期</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}
