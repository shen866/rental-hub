import { Popup } from 'antd-mobile';
import { useState, type ReactNode } from 'react';
import styles from './FinanceSummaryCard.module.css';

/** 从账务页头打开当前业务的汇总面板。 */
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
      <button
        type="button"
        className={styles.summaryButton}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      <Popup
        visible={open}
        aria-label={label}
        onMaskClick={close}
        onClose={close}
        showCloseButton
        closeOnSwipe
      >
        <div className={styles.summaryPanel}>{children}</div>
      </Popup>
    </>
  );
}
