import { Popup } from 'antd-mobile';
import type { MeterReadingsControllerListParams } from '@rental-hub/api-client';
import usePopupVisible from '../../../hooks/usePopupVisible';
import ReadingHistoryList from './ReadingHistoryList';
import popupStyles from '../../../styles/popup.module.css';

/** 在弹层中展示历史抄表记录。 */
export default function ReadingHistoryPopup({
  title,
  emptyDescription,
  filters,
  visible,
  onClose,
}: {
  title: string;
  emptyDescription: string;
  filters: Omit<MeterReadingsControllerListParams, 'page' | 'pageSize'>;
  visible: boolean;
  onClose: () => void;
}) {
  const popupVisible = usePopupVisible(visible);
  return (
    <Popup
      visible={popupVisible}
      onClose={onClose}
      onMaskClick={onClose}
      showCloseButton
      destroyOnClose
      bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyList}`}
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>{title}</h2>
        <ReadingHistoryList
          filters={filters}
          emptyDescription={emptyDescription}
        />
      </div>
    </Popup>
  );
}
