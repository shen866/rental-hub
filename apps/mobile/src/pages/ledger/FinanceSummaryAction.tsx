import { PieOutline } from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import { Popup } from 'antd-mobile';
import { useState, type ReactNode } from 'react';
import popupStyles from '../../styles/popup.module.css';
import styles from './FinanceSummaryCard.module.css';

/** 打开当前账务汇总面板。 */
export default function FinanceSummaryAction({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <ActionButton
        icon={<PieOutline />}
        size="small"
        fill="none"
        color="primary"
        className={styles.summaryButton}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {label}
      </ActionButton>
      <Popup
        visible={open}
        aria-label={label}
        onMaskClick={close}
        onClose={close}
        showCloseButton
        bodyClassName={popupStyles.bottomSheetBody}
        closeOnSwipe
      >
        <div className={`${popupStyles.formPopup} ${styles.summaryPanel}`}>
          {children}
        </div>
      </Popup>
    </>
  );
}
