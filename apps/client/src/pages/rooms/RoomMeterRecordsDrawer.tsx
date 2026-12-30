import type { ComponentProps } from 'react';
import { TaskDrawer } from '../../components/business';
import { RoomMeterRecords } from './RoomMeterRecords';

/** 房间详情和单间录入共用记录抽屉，返回路径由打开入口指定。 */
export function RoomMeterRecordsDrawer({
  onClose,
  onBack,
  ...records
}: ComponentProps<typeof RoomMeterRecords> & {
  onClose: () => void;
  onBack: () => void;
}) {
  return (
    <TaskDrawer
      title="抄表记录"
      grouped
      className="tw:h-[80dvh]"
      onClose={onClose}
      onBack={onBack}
    >
      <RoomMeterRecords {...records} />
    </TaskDrawer>
  );
}
