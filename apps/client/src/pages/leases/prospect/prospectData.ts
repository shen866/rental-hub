import {
  visitsControllerUpdate,
  type Booking,
  type Room,
  type VisitDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useScope } from '../../../auth/useScope';
import { type Action } from '../../../components/ui';
import { money } from '../../../lib/money';
import { roomLayout } from '../../rooms/useInventory';
export const localTime = (v: string) =>
  new Date(Date.parse(v) + 8 * 3600000).toISOString().slice(0, 16);
export type ProspectRow = {
  room: WorkspaceRoomDto;
  profile?: Room;
  visit?: VisitDto;
  booking?: Booking;
  visits?: VisitDto[];
};

export type ProspectTarget =
  | '安排带看'
  | '新增预订'
  | '直接签约'
  | '房间详情'
  | '编辑房间'
  | '带看详情'
  | '带看跟进'
  | '办理签约'
  | '办理记录'
  | '修改带看'
  | '修改预订';
export type ProspectProps = ProspectRow & {
  today: string;
  go: (name: ProspectTarget, visit?: VisitDto) => void;
  finish: (message: string) => void;
};

export function prospectAction(
  label: string,
  icon: Action['icon'],
  onClick: () => void,
): Action {
  return { id: icon + ':' + label, label, icon, onClick };
}

/** 招租入口共用同一房间标识、户型和挂牌价格。 */
export function useProspectRoom(room: WorkspaceRoomDto, profile?: Room) {
  const { label } = useScope();
  const { apartmentId: id, roomNo } = room;
  const roomDescription = [
    roomLayout(profile) || '户型待补充',
    profile?.area == null ? '面积待补充' : profile.area + '㎡',
    profile?.direction ? '朝' + profile.direction : '朝向待补充',
  ].join(' · ');
  const title = label(id, room.apartmentName) + ' · ' + roomNo;
  const rent =
    profile?.targetRent == null ? '待定价' : money(profile.targetRent);

  return { title, roomDescription, rent };
}

/** 修改带看时保留本次未编辑的字段和原记录版本。 */
export function updateVisit(
  roomId: string,
  visit: VisitDto,
  request: RequestInit,
  changes: Partial<
    Pick<VisitDto, 'note' | 'startsAt' | 'phone' | 'contactName'>
  > & { closed?: boolean },
) {
  const { contactName, phone, note, startsAt, version } = visit;
  return visitsControllerUpdate(
    visit.id,
    {
      roomId,
      contactName,
      phone,
      note: note ?? '',
      startsAt,
      version,
      closed: false,
      ...changes,
    },
    request,
  );
}
