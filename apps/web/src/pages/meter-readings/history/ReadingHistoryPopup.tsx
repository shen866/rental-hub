import { Popup } from 'antd-mobile';
import type { MeterReadingsControllerListParams } from '@rental-hub/api-client';
import usePopupVisible from '../../../hooks/usePopupVisible';
import ReadingHistoryList from './ReadingHistoryList';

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
      bodyClassName="bottom-sheet scope-popup-bottom-sheet-body-list [--sheet-height:75dvh]"
    >
      <div
        className="[--form-popup-gutter:var(--space-16)] max-h-[inherit]
        [padding:0_var(--form-popup-gutter)_calc(var(--space-24)_+_env(safe-area-inset-bottom,0px))]
        overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]
        [.scope-popup-bottom-sheet-body-list_&]:h-full"
      >
        <h2
          className="sticky top-0 z-2 [padding:var(--space-20)_40px_var(--space-12)_0] bg-surface text-ui-title
          font-semibold leading-ui-heading"
        >
          {title}
        </h2>
        <ReadingHistoryList
          filters={filters}
          emptyDescription={emptyDescription}
        />
      </div>
    </Popup>
  );
}
