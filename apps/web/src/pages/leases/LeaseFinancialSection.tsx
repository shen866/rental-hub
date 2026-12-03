import { Card, Space, Tag } from 'antd-mobile';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import ContractDepositRecords from '../deposits/ContractDepositRecords';
import { rentCycleLabels, tenantDepositStatusLabels } from '../../lib/labels';
import { formatMoney } from '../../lib/format';
import cardStyles from '../../styles/card.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import recordStyles from '../../styles/record.module.css';

/** 分别展示押金和付款约定，押金明细沿用押金查看权限。 */
export default function LeaseFinancialSection({
  lease,
  canViewDeposits,
}: {
  lease: LeaseDetailResponseDto;
  canViewDeposits: boolean;
}) {
  const roomDeposit = lease.deposits.find((deposit) => deposit.type === 'ROOM');
  const deposits = [
    {
      key: 'room',
      name: '房租押金',
      amount: lease.depositAmount,
      status: roomDeposit?.status,
    },
    ...(canViewDeposits
      ? lease.deposits
          .filter((deposit) => deposit.type === 'KEY')
          .map((deposit) => ({
            key: deposit.id,
            name: '钥匙押金',
            amount: deposit.amount,
            status: deposit.status,
          }))
      : []),
  ];
  const rowClass = `${recordStyles.recordRow} ${recordStyles.recordRowMain}`;
  return (
    <>
      <Card
        className={cardStyles.card}
        headerClassName={cardStyles.sectionHeading}
        title={<h2>押金</h2>}
        extra={
          canViewDeposits &&
          lease.deposits.length > 0 && (
            <ContractDepositRecords deposits={lease.deposits} />
          )
        }
      >
        <div className={recordStyles.recordList}>
          {deposits.map((deposit) => (
            <div key={deposit.key} className={rowClass}>
              <span>{deposit.name}</span>
              <Space wrap align="center">
                <Tag
                  className={statusStyles.statusTag}
                  color={mobileStatusColor(deposit.status ?? 'UNVERIFIED')}
                  fill="outline"
                >
                  {deposit.status
                    ? (tenantDepositStatusLabels[deposit.status] ??
                      deposit.status)
                    : '未记录'}
                </Tag>
                <strong>{formatMoney(deposit.amount)}</strong>
              </Space>
            </div>
          ))}
        </div>
      </Card>
      <Card
        className={cardStyles.card}
        headerClassName={cardStyles.sectionHeading}
        title={<h2>付款约定</h2>}
      >
        <div className={recordStyles.recordList}>
          <div className={rowClass}>
            <span>付款周期</span>
            <strong>
              {rentCycleLabels[lease.rentCycle] ?? lease.rentCycle}
            </strong>
          </div>
          <div className={rowClass}>
            <span>付款日</span>
            <strong>每月 {lease.paymentDay} 日</strong>
          </div>
        </div>
      </Card>
    </>
  );
}
