import type { RoomReselection } from '../useRecruitSelection';
import type { useTaskDraft } from '../../../components/business/useTaskDraft';
import type { ProspectProps, ProspectTarget } from './prospectData';
import { BookingDetails } from './BookingDetails';
import { BookingForm } from './BookingForm';
import { BookingHistory } from './BookingHistory';
import { ViewingRoom } from './ViewingRoom';
import { VisitDetails } from './VisitDetails';
import { VisitFollowUp } from './VisitFollowUp';
import { VisitForm } from './VisitForm';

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
  visits,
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
        <ViewingRoom room={room} profile={profile} visits={visits} go={go} />
      );
    case 'visitDetails':
      return (
        <VisitDetails
          room={room}
          profile={profile}
          visit={visit}
          go={go}
          finish={finish}
        />
      );
    case 'newVisit':
    case 'editVisit':
      return (
        <VisitForm
          reselect={reselect}
          onEdit={draft.edit}
          room={room}
          profile={profile}
          visits={visits}
          visit={visit}
          today={today}
          finish={finish}
        />
      );
    case 'followUp':
      return (
        <VisitFollowUp
          onEdit={draft.edit}
          room={room}
          visit={visit}
          finish={finish}
        />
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
