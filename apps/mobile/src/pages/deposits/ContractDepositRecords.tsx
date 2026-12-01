import ActionButton from '../../components/ActionButton';
import { CollectMoneyOutline } from 'antd-mobile-icons';
import { Popup } from 'antd-mobile';
import type { Deposit, LandlordDepositDetailDto } from '@rental-hub/api-client';
import { useId, useState } from 'react';
import AsyncContent from '../../components/AsyncContent';
import DepositCard from './DepositCard';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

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
      <ActionButton
        icon={<CollectMoneyOutline />}
        size="small"
        fill="outline"
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={() => setVisible(true)}
      >
        查看押金记录
      </ActionButton>
      <Popup
        visible={visible}
        onClose={close}
        onMaskClick={close}
        showCloseButton
        bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyList}`}
        destroyOnClose
      >
        <div
          className={popupStyles.formPopup}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <h2 className={popupStyles.popupTitle} id={titleId}>
            押金记录
          </h2>
          <AsyncContent
            loading={loading}
            error={error}
            empty={!deposits.length}
            onRetry={onRetry}
          >
            <div className={layoutStyles.entityList}>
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
