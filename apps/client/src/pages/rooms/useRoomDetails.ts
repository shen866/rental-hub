import {
  bookingsControllerList,
  leaseChargesControllerDeposit,
  leasesControllerGetById,
  roomsControllerGetById,
  visitsControllerList,
  workOrdersControllerList,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { useRead } from '../../lib/operations';

export type RoomDetailData = ReturnType<typeof useRoomDetails>;

/** 只按当前房态和公寓权限查询，日历中的历史与推演不作为办理依据。 */
export function useRoomDetails(room: WorkspaceRoomDto, visitId: string) {
  const { can } = useScope();
  const { apartmentId: id, roomId } = room;
  const day = room.days[0];
  const { leaseId, bookingId } = day;
  const allow = (permission: string) => can(id, permission);
  const view = allow('lease:view');
  const viewBills = allow('bill:view');
  const leased = day.occupancy === 'OCCUPIED',
    reserved = day.booking === 'RESERVED',
    repair = day.maintenance === 'BLOCKING';
  const viewRepairs = repair && allow('work_order:view');
  const repairs = useRead(
    id,
    ['open-repairs', roomId],
    (r) =>
      workOrdersControllerList({ roomId, scope: 'OPEN', pageSize: 100 }, r),
    viewRepairs,
  );
  const profile = useRead(id, ['room', roomId], (r) =>
    roomsControllerGetById(roomId, r),
  );
  const lease = useRead(
    id,
    ['room-lease', leaseId],
    (r) => leasesControllerGetById(leaseId, r),
    !!leaseId && view,
  );
  const charges = useRead(
    id,
    ['deposit', leaseId],
    (r) => leaseChargesControllerDeposit(leaseId, r),
    !!leaseId && viewBills,
  );
  const bookings = useRead(
    id,
    ['booking', bookingId],
    (r) => bookingsControllerList({ bookingId }, r),
    reserved && !!bookingId && view,
  );
  const visits = useRead(
    id,
    ['visits', roomId],
    (r) => visitsControllerList({ roomId }, r),
    view && !leased && !reserved,
  );
  const canRecord = viewBills && allow('meter:record');
  const booking = bookings.data?.items.find(
    (b) => b.roomId === roomId && b.id === bookingId,
  );
  const activeVisits = visits.data?.items.filter((v) => !v.closedAt) ?? [];
  const visit = activeVisits.find((v) => v.id === visitId) ?? activeVisits[0];
  const failed = [repairs, profile, lease, charges, bookings, visits].find(
    (q) => q.error,
  );

  return {
    day,
    leased,
    reserved,
    repair,
    profile,
    lease,
    charges: charges.data,
    repairs: repairs.data?.items,
    booking,
    activeVisits,
    visit,
    failed,
    canRecord,
    viewBills,
    viewRepairs,
    viewLease: view,
    manageLease: view && allow('lease:manage'),
    collectPayment: allow('payment:collect'),
    manageBills: allow('bill:manage'),
    manageOrders: allow('work_order:manage'),
    viewLedger: allow('ledger:view'),
    viewDeposit: allow('deposit:view'),
  };
}
