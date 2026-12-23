import { useScope } from '../../../auth/useScope';
import { Notice } from '../../../components/business';
import { RoomProfile } from '../RoomProfile';
import type { RoomPageProps } from './roomViews';

/** 房间资料加载完成且具备管理权限时开放编辑。 */
export function RoomEdit({ room, data, finish }: RoomPageProps) {
  const { can } = useScope();
  if (data.profile.isLoading) return <Notice message="正在读取房间资料…" />;
  if (!can(room.apartmentId, 'room:manage') || !data.profile.data) return null;
  return (
    <RoomProfile
      room={room}
      profile={data.profile.data}
      saved={() => finish('已更新房间资料')}
    />
  );
}
