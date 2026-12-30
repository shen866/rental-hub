import {
  visitsControllerUpdate,
  type Booking,
  type Room,
  type VisitDto,
  type VisitInputDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { roomCaption } from '../../../components/business/Picker/roomSelection';
import { useScope } from '../../../auth/useScope';
import type { Action } from '../../../components/ui';
import { money } from '../../../lib/money';
import { roomLayout } from '../../rooms/roomFacts';

export const localTime = (v: string) =>
  new Date(Date.parse(v) + 8 * 3600000).toISOString().slice(0, 16);
export type ProspectRow = {
  room: WorkspaceRoomDto;
  profile?: Room;
  visit?: VisitDto;
  booking?: Booking;
};

export type VisitView =
  'newVisit' | 'editVisit' | 'visitDetails' | 'followUp' | 'matches';
export type Lead = { visit: VisitDto };
export type ProspectTarget =
  | 'viewingRoom'
  | 'bookingDetails'
  | 'newBooking'
  | 'editBooking'
  | 'bookingHistory'
  | 'roomDetails'
  | 'editRoom'
  | 'directSign'
  | 'bookingSign';
export type ProspectProps = ProspectRow & {
  today: string;
  go: (name: Exclude<ProspectTarget, 'viewingRoom'>) => void;
  close: () => void;
  finish: (message: string) => void;
};

export function prospectAction(
  id: ProspectTarget | VisitView | 'cancel' | 'expire' | 'endVisit',
  label: string,
  icon: Action['icon'],
  onClick: () => void,
): Action {
  return {
    id,
    label,
    icon,
    onClick,
    danger: id === 'cancel' || id === 'endVisit',
  };
}

/** 招租入口共用同一房间标识、户型和挂牌价格。 */
export function useProspectRoom(room: WorkspaceRoomDto, profile?: Room) {
  const { label } = useScope();
  const { apartmentId: id } = room;
  const roomDescription = [
    roomLayout(profile) || '户型待补充',
    profile?.area == null ? '面积待补充' : profile.area + '㎡',
    profile?.direction ? '朝' + profile.direction : '朝向待补充',
  ].join(' · ');
  const title = roomCaption(label(id, room.apartmentName), room);
  const rent =
    profile?.targetRent == null ? '待定价' : money(profile.targetRent);

  return { title, roomDescription, rent };
}

/** 修改带看时保留本次未编辑的字段和原记录版本。 */
export function updateVisit(
  visit: VisitDto,

  changes: Partial<VisitInputDto> & {
    closed?: boolean;
  },
) {
  const { contactName, phone, note, startsAt, version } = visit;
  return visitsControllerUpdate(visit.id, {
    region: visit.region,
    layout: visit.layout,
    minRent: visit.minRent,
    maxRent: visit.maxRent,
    contactName,
    phone,
    note: note ?? '',
    startsAt,
    version,
    closed: false,
    ...changes,
  });
}
