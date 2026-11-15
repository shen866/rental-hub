import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import Section from '../../components/Section';
import LeaseDepositItem from './LeaseDepositItem';
import LeaseKeysSection from './LeaseKeysSection';

/** 押金明细统一承载房间押金与钥匙的发放、退还和资金记录。 */
export default function LeaseDepositsSection({
  deposits,
  leaseId,
  canViewKeys,
  canManageKeys,
  active,
}: {
  deposits: LeaseDetailResponseDto['deposits'];
  leaseId: string;
  canViewKeys: boolean;
  canManageKeys: boolean;
  active: boolean;
}) {
  return (
    <Section title="押金明细">
      <div className="record-list">
        {deposits
          .filter((deposit) => deposit.type !== 'KEY' || !canViewKeys)
          .map((deposit) => (
            <LeaseDepositItem key={deposit.id} deposit={deposit} />
          ))}
      </div>
      {canViewKeys && (
        <LeaseKeysSection
          leaseId={leaseId}
          active={active}
          canManage={canManageKeys}
          deposits={deposits.filter((deposit) => deposit.type === 'KEY')}
        />
      )}
    </Section>
  );
}
