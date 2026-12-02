import { Card, Tag, Space } from 'antd-mobile';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import ContractDepositRecords from '../deposits/ContractDepositRecords';
import DescriptionList from '../../components/DescriptionList';
import {
  leaseStatusLabels,
  rentCycleLabels,
  tenantDepositStatusLabels,
} from '../../lib/labels';
import { formatDate, formatMoney } from '../../lib/format';
import cardStyles from '../../styles/card.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

/** 展示合同条款、房租押金状态和附加费，并提供押金记录入口。 */
export default function LeaseContractInfoSection({
  lease,
  canViewDeposits,
}: {
  lease: LeaseDetailResponseDto;
  canViewDeposits: boolean;
}) {
  const roomDeposit = lease.deposits.find((deposit) => deposit.type === 'ROOM');
  const signedEndDate =
    lease.signedEndDate ?? lease.originalEndDate ?? lease.endDate;
  const isAutoRenewing = lease.status === 'RENEWING' && lease.endDate === null;
  return (
    <Card
      extra={
        <Tag
          className={statusStyles.statusTag}
          color={mobileStatusColor(lease.status)}
          fill="outline"
        >
          {leaseStatusLabels[lease.status] ?? lease.status}
        </Tag>
      }
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>合同信息</h2>}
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
                <Tag
                  className={statusStyles.statusTag}
                  color={mobileStatusColor(roomDeposit?.status ?? 'UNVERIFIED')}
                  fill="outline"
                >
                  {(roomDeposit
                    ? tenantDepositStatusLabels[roomDeposit.status]
                    : '未记录') ??
                    roomDeposit?.status ??
                    'UNVERIFIED'}
                </Tag>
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
                  <Tag
                    className={statusStyles.statusTag}
                    color={mobileStatusColor('RENEWING')}
                    fill="outline"
                  >
                    自动续期中
                  </Tag>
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
      {canViewDeposits && lease.deposits.length > 0 && (
        <div
          className={`${layoutStyles.inlineActions} ${popupStyles.popupSection}`}
        >
          <ContractDepositRecords deposits={lease.deposits} />
        </div>
      )}
      {lease.fees.length > 0 && (
        <div>
          <h3>附加费</h3>
          <div className={recordStyles.recordList}>
            {lease.fees.map((fee) => (
              <div
                className={`${recordStyles.recordRow} ${recordStyles.recordRowMain}`}
                key={fee.id}
              >
                <span>{fee.name}</span>
                <strong>{formatMoney(fee.amount)} / 期</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
