import type { ProspectTarget } from './prospectData';
import { BookingDetails } from './BookingDetails';
import { BookingForm } from './BookingForm';
import { BookingHistory } from './BookingHistory';
import { ViewingRoom } from './ViewingRoom';
import { VisitDetails } from './VisitDetails';
import { VisitFollowUp } from './VisitFollowUp';
import { VisitForm } from './VisitForm';

export const prospectViews = {
  viewingRoom: ViewingRoom,
  visitDetails: VisitDetails,
  newVisit: VisitForm,
  editVisit: VisitForm,
  followUp: VisitFollowUp,
  bookingDetails: BookingDetails,
  newBooking: BookingForm,
  editBooking: BookingForm,
  bookingHistory: BookingHistory,
};
export const taskTitles: Record<ProspectTarget, string> = {
  viewingRoom: '看房信息',
  visitDetails: '带看详情',
  newVisit: '安排带看',
  editVisit: '修改带看',
  followUp: '带看跟进',
  bookingDetails: '预订详情',
  newBooking: '新增预订',
  editBooking: '修改预订',
  bookingHistory: '办理记录',
  roomDetails: '房间详情',
  editRoom: '编辑房间',
  directSign: '创建租约',
  bookingSign: '创建租约',
};
