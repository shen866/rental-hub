import { startOfDay } from '../../common/utils/date.util';
import { RoomStatus } from '../apartments/entities/room.entity';
import type { RoomDayDto } from './dto/room-state.dto';

export type RoomHistory = {
  since: string;
  status: RoomStatus;
  handoverOn: string | null;
};
export type RoomFacts = {
  status: RoomStatus;
  handoverOn: string | null;
  canRent: boolean;
  masterStart: string | null;
  masterEnd: string | null;
  staged: boolean;
  leaseId: string | null;
  contractStatus: 'ACTIVE' | 'EXPIRED' | null;
  startDate: string | null;
  endDate: string | null;
  checkout: string | null;
  transferOut: string | null;
  transferIn: string | null;
  bookingId: string | null;
  checkInDate: string | null;
  blocked: boolean;
};

const expiryWindowDays = 30;

function operation(status: RoomStatus): RoomDayDto['operation'] {
  if (status === RoomStatus.PENDING_START) return 'PREPARING';
  if (status === RoomStatus.EXITED) return 'CLOSED';
  return 'OPERATING';
}

/** 历史按日终变更点还原。预订、工单与计划没有完整的历史快照，禁止回填今天的标记。 */
export function historicalRoomDay(
  day: string,
  history?: RoomHistory,
): RoomDayDto {
  const base: RoomDayDto = {
    day,
    source: 'MISSING',
    operation: 'UNKNOWN',
    occupancy: 'UNKNOWN',
    fulfillment: 'UNKNOWN',
    booking: 'UNKNOWN',
    plan: 'UNKNOWN',
    maintenance: 'UNKNOWN',
    signing: 'UNKNOWN',
  };
  if (!history || history.since > day) return base;
  const { status, handoverOn } = history;
  base.source = 'HISTORY';
  base.operation = operation(status);
  const released =
    status === RoomStatus.PENDING_MOVE_OUT && handoverOn && day >= handoverOn;
  if (
    status === RoomStatus.VACANT ||
    released ||
    base.operation !== 'OPERATING'
  ) {
    base.occupancy = 'VACANT';
    base.fulfillment = 'NONE';
  } else {
    base.occupancy = 'OCCUPIED';
    if (status === RoomStatus.OCCUPIED) base.fulfillment = 'ONGOING';
    if (status === RoomStatus.PENDING_MOVE_IN && handoverOn)
      base.fulfillment = day < handoverOn ? 'PENDING_MOVE_IN' : 'ONGOING';
  }
  return base;
}

function leaseExpiry(day: string, end: string | null): RoomDayDto['expiry'] {
  if (!end) return 'OPEN_ENDED';
  if (day > end) return 'EXPIRED';
  return startOfDay(end).diff(startOfDay(day), 'day') <= expiryWindowDays
    ? 'EXPIRING'
    : 'NORMAL';
}

function roomPlan(
  f: RoomFacts,
  handover: string | null,
): Pick<RoomDayDto, 'plan' | 'planDate'> {
  if (f.checkout) return { plan: 'CHECKOUT', planDate: f.checkout };
  if (f.transferOut) return { plan: 'TRANSFER_OUT', planDate: f.transferOut };
  if (f.transferIn) return { plan: 'TRANSFER_IN', planDate: f.transferIn };
  if (handover) return { plan: 'HANDOVER', planDate: handover };
  return { plan: 'NONE' };
}

function fulfillment(
  held: boolean,
  startDate: string | null,
  day: string,
): RoomDayDto['fulfillment'] {
  if (!held) return 'NONE';
  if (!startDate) return 'UNKNOWN';
  return day < startDate ? 'PENDING_MOVE_IN' : 'ONGOING';
}

/** 当前办理须等实际释放，未来日历仅推演已经办结的交接。 */
function canOffer(f: RoomFacts, day: string, projectedRelease: boolean) {
  return (
    (f.status === RoomStatus.VACANT || projectedRelease) &&
    !f.leaseId &&
    !f.staged &&
    !f.blocked &&
    !f.transferIn &&
    f.canRent &&
    f.masterStart !== null &&
    f.masterStart <= day &&
    f.masterEnd !== null &&
    day <= f.masterEnd
  );
}

/** 只由实际履约和房间状态判定占用。合同到期、预约日期和工单预计完工日均不释放房间。 */
export function projectRoomDay(
  f: RoomFacts,
  day: string,
  today: string,
  leaseView: boolean,
): RoomDayDto {
  const handover =
    f.status === RoomStatus.PENDING_MOVE_OUT && !f.leaseId
      ? f.handoverOn
      : null;
  const released = !!handover && day >= handover;
  const vacant = released || f.status === RoomStatus.VACANT;
  const held = !!f.leaseId || (!vacant && operation(f.status) === 'OPERATING');
  const reserved = !!f.bookingId && !!f.checkInDate && day <= f.checkInDate;
  const { plan, planDate } = roomPlan(f, released ? null : handover);
  const state: RoomDayDto = {
    day,
    source: day === today ? 'CURRENT' : 'PROJECTED',
    operation: operation(f.status),
    occupancy: held ? 'OCCUPIED' : 'VACANT',
    fulfillment: fulfillment(held, f.startDate, day),
    booking: reserved ? 'RESERVED' : 'NONE',
    plan,
    maintenance: f.blocked ? 'BLOCKING' : 'NONE',
    signing: 'BLOCKED',
  };
  if (canOffer(f, day, day > today && released))
    state.signing = reserved ? 'BOOKING_ONLY' : 'DIRECT';
  if (leaseView) {
    if (f.leaseId) {
      state.leaseId = f.leaseId;
      if (day === today && f.contractStatus)
        state.contractStatus = f.contractStatus;
      state.expiry = leaseExpiry(day, f.endDate);
      if (f.endDate) state.endDate = f.endDate;
    }
    if (planDate) state.planDate = planDate;
    if (reserved && f.bookingId) state.bookingId = f.bookingId;
  }
  return state;
}
