import type { RoomReselection } from '../useRecruitSelection';
import type { useTaskDraft } from '../../../components/business/useTaskDraft';
import type { ProspectProps, ProspectTarget } from './prospectData';
import { BookingDetails } from './BookingDetails';
import { BookingForm } from './BookingForm';
import { BookingHistory } from './BookingHistory';
import { ViewingRoom } from './ViewingRoom';
export type ProspectView = Exclude<
  ProspectTarget,
  'roomDetails' | 'editRoom' | 'directSign' | 'bookingSign'
>;
export function ProspectTask({
  view,
  reselect,
  draft,
  room,
  profile,
  visit,

  booking,
  today,
  go,
  finish,
  close,
}: ProspectProps & {
  view: ProspectView;
  reselect?: RoomReselection;
  draft: ReturnType<typeof useTaskDraft>;
}) {
  switch (view) {
    case 'viewingRoom':
      return (
        <ViewingRoom visit={visit} room={room} profile={profile} go={go} />
      );
    case 'bookingDetails':
      return (
        <BookingDetails
          room={room}
          profile={profile}
          booking={booking}
          go={go}
          finish={finish}
          close={close}
        />
      );
    case 'newBooking':
    case 'editBooking':
      return (
        <BookingForm
          reselect={reselect}
          taskDraft={draft}
          room={room}
          profile={profile}
          booking={booking}
          visit={visit}
          today={today}
          finish={finish}
        />
      );
    case 'bookingHistory':
      return (
        <BookingHistory apartmentId={room.apartmentId} booking={booking} />
      );
  }
}
