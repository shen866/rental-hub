import { CollectMoneyOutline } from 'antd-mobile-icons';
import { Button } from 'antd-mobile';
import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import type { Deposit, LandlordDepositDetailDto } from '@rental-hub/api-client';
import { useState } from 'react';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DepositCard from './DepositCard';

/** 在合同详情内查看各类押金和收付记录。 */
export default function ContractDepositRecords({
  deposits,
  loading = false,
  error,
  onRetry,
}: {
  deposits: (Deposit | LandlordDepositDetailDto)[];
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const close = () => setVisible(false);

  return (
    <>
      <Button
        size="small"
        fill="outline"
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={() => setVisible(true)}
      >
        <CollectMoneyOutline aria-hidden="true" />
        查看押金记录
      </Button>
      <ResponsivePopup
        detail
        formLayout
        label="押金记录"
        visible={visible}
        onClose={close}
      >
        <AsyncContent
          loading={loading}
          error={error}
          empty={!deposits.length}
          onRetry={onRetry}
        >
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-2">
            {deposits.map((deposit) => (
              <DepositCard key={deposit.id} deposit={deposit} />
            ))}
          </div>
        </AsyncContent>
      </ResponsivePopup>
    </>
  );
}
