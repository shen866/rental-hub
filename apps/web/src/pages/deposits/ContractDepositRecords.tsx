import { CollectMoneyOutline } from 'antd-mobile-icons';
import { Button, Popup } from 'antd-mobile';
import type { Deposit, LandlordDepositDetailDto } from '@rental-hub/api-client';
import { useId, useState } from 'react';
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
  const titleId = useId();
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
      <Popup
        visible={visible}
        onClose={close}
        onMaskClick={close}
        showCloseButton
        bodyClassName="bottom-sheet scope-popup-bottom-sheet-body-list [--sheet-height:75dvh]"
        destroyOnClose
      >
        <div
          className="[--form-popup-gutter:var(--space-16)] max-h-[inherit]
            [padding:0_var(--form-popup-gutter)_calc(var(--space-24)_+_env(safe-area-inset-bottom,0px))]
            overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]
            [.scope-popup-bottom-sheet-body-list_&]:h-full"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <h2
            className="sticky top-0 z-2 [padding:var(--space-20)_40px_var(--space-12)_0] bg-surface text-ui-title
              font-semibold leading-ui-heading"
            id={titleId}
          >
            押金记录
          </h2>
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
        </div>
      </Popup>
    </>
  );
}
