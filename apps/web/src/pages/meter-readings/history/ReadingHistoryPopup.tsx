import type { ComponentProps } from 'react';
import RecordDetailOverlay from '../../../components/RecordDetailOverlay';
import ReadingHistoryList from './ReadingHistoryList';

/** 在弹层中展示历史抄表记录。 */
export default function ReadingHistoryPopup({
  title,
  emptyDescription,
  scope,
  room,
  visible,
  onClose,
}: {
  title: string;
  emptyDescription: string;
  scope: ComponentProps<typeof ReadingHistoryList>['scope'];
  room: ComponentProps<typeof ReadingHistoryList>['room'];
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <RecordDetailOverlay label={title} visible={visible} onClose={onClose}>
      <ReadingHistoryList
        scope={scope}
        room={room}
        emptyDescription={emptyDescription}
      />
    </RecordDetailOverlay>
  );
}
