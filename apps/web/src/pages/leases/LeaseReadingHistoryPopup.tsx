import ReadingHistoryPopup from '../meter-readings/ReadingHistoryPopup';

/** 展示该租约的全部历史水电读数。 */
export default function LeaseReadingHistoryPopup({
  leaseId,
  onClose,
}: {
  leaseId: string;
  onClose: () => void;
}) {
  return (
    <ReadingHistoryPopup
      title="历史抄表记录"
      emptyDescription="该租约暂无历史抄表记录"
      filters={{ leaseId }}
      onClose={onClose}
    />
  );
}
