import { LoadingState } from '../../../components/ui';
import { useScope } from '../../../auth/useScope';

import { RoomProfile } from '../RoomProfile';
import type { WorkspaceRoomDto } from '@rental-hub/api-client';
import type { RoomDetailData } from '../useRoomDetails';

/** 房间资料加载完成且具备管理权限时开放编辑。 */
export function RoomEdit({
  room,
  profile,
  finish,
}: {
  room: WorkspaceRoomDto;
  profile: RoomDetailData['profile'];
  finish: (message: string) => Promise<void>;
}) {
  const { can } = useScope();
  if (profile.isLoading) return <LoadingState>正在读取房间资料…</LoadingState>;
  if (!can(room.apartmentId, 'room:manage') || !profile.data) return null;
  return (
    <RoomProfile
      room={room}
      profile={profile.data}
      saved={() => finish('已更新房间资料')}
    />
  );
}
