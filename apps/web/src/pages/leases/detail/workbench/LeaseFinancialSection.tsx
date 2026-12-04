import { Card, Space, Tag } from 'antd-mobile';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../../lib/status-color';
import ContractDepositRecords from '../../../deposits/ContractDepositRecords';
import { tenantDepositStatusLabels } from '../../../../lib/labels';
import { formatMoney } from '../../../../lib/format';

/** 展示房租押金，按押金查看权限显示钥匙押金和押金记录。 */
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
  const rowClass =
    'min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0 flex items-start justify-between gap-3 [&>:first-child]:min-w-0';
  return (
    <section aria-labelledby="lease-deposits-heading">
      <div className="section-heading">
        <h2 id="lease-deposits-heading">押金</h2>
        {canViewDeposits && lease.deposits.length > 0 && (
          <ContractDepositRecords deposits={lease.deposits} />
        )}
      </div>
      <Card className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card">
        <div className="flex flex-col gap-0">
          {deposits.map((deposit) => (
            <div key={deposit.key} className={rowClass}>
              <span>{deposit.name}</span>
              <Space wrap align="center">
                <Tag
                  className="status-tag"
                  color={mobileStatusColor(deposit.status ?? 'UNVERIFIED')}
                  fill="outline"
                >
                  {deposit.status
                    ? (tenantDepositStatusLabels[deposit.status] ??
                      deposit.status)
                    : '未记录'}
                </Tag>
                <strong className="text-(--accent-purple)">
                  {formatMoney(deposit.amount)}
                </strong>
              </Space>
            </div>
          ))}
        </div>
      </Card>
    </section>
  );
}
