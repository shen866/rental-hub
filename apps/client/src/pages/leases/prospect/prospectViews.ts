import { BookingDetails } from './BookingDetails';
import { BookingForm } from './BookingForm';
import { BookingHistory } from './BookingHistory';
import { ViewingRoom } from './ViewingRoom';
import { VisitDetails } from './VisitDetails';
import { VisitFollowUp } from './VisitFollowUp';
import { VisitForm } from './VisitForm';

export const prospectViews = {
  带看房间: ViewingRoom,
  带看详情: VisitDetails,
  安排带看: VisitForm,
  修改带看: VisitForm,
  带看跟进: VisitFollowUp,
  预订详情: BookingDetails,
  新增预订: BookingForm,
  修改预订: BookingForm,
  办理记录: BookingHistory,
};
