import RecordDetailOverlay from '../../components/RecordDetailOverlay';
import type { Deposit, LandlordDepositDetailDto } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DepositCard from './DepositCard';

/** 在合同详情内查看各类押金和收付记录。 */
export default function ContractDepositRecords({
  deposits,
  visible,
  onClose,
  loading = false,
  error,
  onRetry,
}: {
  visible: boolean;
  onClose: () => void;
  deposits: (Deposit | LandlordDepositDetailDto)[];
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  return (
    <RecordDetailOverlay label="押金记录" visible={visible} onClose={onClose}>
      <AsyncContent
        loading={loading}
        error={error}
        empty={!deposits.length}
        onRetry={onRetry}
      >
        <div className="card-grid">
          {deposits.map((deposit) => (
            <DepositCard key={deposit.id} deposit={deposit} />
          ))}
        </div>
      </AsyncContent>
    </RecordDetailOverlay>
  );
}
