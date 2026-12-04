import type { MeterReadingsControllerListParams } from '@rental-hub/api-client';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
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
  return (
    <ResponsivePopup
      detail
      formLayout
      label={title}
      visible={visible}
      onClose={onClose}
    >
      <ReadingHistoryList
        filters={filters}
        emptyDescription={emptyDescription}
      />
    </ResponsivePopup>
  );
}
