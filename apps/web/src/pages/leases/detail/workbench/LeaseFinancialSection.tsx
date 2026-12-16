import { useState } from 'react';
import { CollectMoneyOutline } from 'antd-mobile-icons';
import { Button, Card, Space, Tag } from 'antd-mobile';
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
  const [visible, setVisible] = useState(false);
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
  const rowClass = 'record-row record-heading';
  return (
    <section aria-labelledby="lease-deposits-heading">
      <div className="section-heading">
        <h2 id="lease-deposits-heading">押金</h2>
        {canViewDeposits && lease.deposits.length > 0 && (
          <>
            {' '}
            <Button
              size="small"
              fill="outline"
              aria-haspopup="dialog"
              aria-expanded={visible}
              onClick={() => setVisible(true)}
            >
              <CollectMoneyOutline aria-hidden="true" />
              押金记录
            </Button>
            <ContractDepositRecords
              deposits={lease.deposits}
              visible={visible}
              onClose={() => setVisible(false)}
            />
          </>
        )}
      </div>
      <Card className="card-frame">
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
