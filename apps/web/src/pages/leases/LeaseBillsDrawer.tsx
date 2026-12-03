import ResponsivePopup from '../../components/ResponsivePopup';
import LeaseStatements from '../bills/LeaseStatements';
import popupStyles from '../../styles/popup.module.css';

/** 展示租约历次出具的账单，费用归入对应账单。 */
export default function LeaseBillsDrawer({
  leaseId,
  visible,
  onClose,
}: {
  leaseId: string;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <ResponsivePopup
      visible={visible}
      detail
      label="账单流水"
      onClose={onClose}
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>账单流水</h2>
        <LeaseStatements leaseId={leaseId} />
      </div>
    </ResponsivePopup>
  );
}
