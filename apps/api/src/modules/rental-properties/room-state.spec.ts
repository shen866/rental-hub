import { RoomStatus } from '../apartments/entities/room.entity';
import {
  historicalRoomDay,
  projectRoomDay,
  type RoomFacts,
} from './room-state';

const today = '2026-12-31';
const tomorrow = '2027-01-01';
const vacant: RoomFacts = {
  status: RoomStatus.VACANT,
  handoverOn: null,
  canRent: true,
  masterStart: today,
  masterEnd: tomorrow,
  staged: false,
  leaseId: null,
  contractStatus: null,
  startDate: null,
  endDate: null,
  checkout: null,
  transferOut: null,
  transferIn: null,
  bookingId: null,
  checkInDate: null,
  blocked: false,
};
const project = (values: Partial<RoomFacts>, day = today) =>
  projectRoomDay({ ...vacant, ...values }, day, today, true);

describe('业务日房态', () => {
  it('筹备、退出、待迁入、上游未生效与超期均阻止直接出租', () => {
    expect(project({ status: RoomStatus.PENDING_START })).toMatchObject({
      operation: 'PREPARING',
      signing: 'BLOCKED',
    });
    expect(project({ status: RoomStatus.EXITED })).toMatchObject({
      operation: 'CLOSED',
      signing: 'BLOCKED',
    });
    for (const reason of [
      { staged: true },
      { canRent: false },
      { masterStart: tomorrow },
      { blocked: true },
      { transferIn: tomorrow },
    ]) {
      expect(project(reason)).toMatchObject({
        occupancy: 'VACANT',
        signing: 'BLOCKED',
      });
    }
    expect(project({}, tomorrow).signing).toBe('DIRECT');
    expect(project({}, '2027-01-02').signing).toBe('BLOCKED');
  });

  it('有效预订和维修限制可同时存在，预计完工不解除限制', () => {
    const booking = { bookingId: 'b', checkInDate: today };
    expect(project(booking).signing).toBe('BOOKING_ONLY');
    expect(project({ ...booking, blocked: true })).toMatchObject({
      booking: 'RESERVED',
      maintenance: 'BLOCKING',
      signing: 'BLOCKED',
    });
    expect(project({ ...booking, blocked: true }, tomorrow)).toMatchObject({
      booking: 'NONE',
      maintenance: 'BLOCKING',
      signing: 'BLOCKED',
    });
  });

  it('预约退租不掩盖待入住，履约和自然到期独立，过期仍占房', () => {
    const held: Partial<RoomFacts> = {
      status: RoomStatus.PENDING_MOVE_OUT,
      leaseId: 'l',
      contractStatus: 'ACTIVE',
      startDate: tomorrow,
      checkout: tomorrow,
    };
    expect(project(held)).toMatchObject({
      fulfillment: 'PENDING_MOVE_IN',
      plan: 'CHECKOUT',
      expiry: 'OPEN_ENDED',
      contractStatus: 'ACTIVE',
    });
    expect(project(held, tomorrow)).toMatchObject({
      fulfillment: 'ONGOING',
      occupancy: 'OCCUPIED',
      signing: 'BLOCKED',
    });
    expect(project({ ...held, endDate: '2027-01-31' }).expiry).toBe('NORMAL');
    expect(project({ ...held, endDate: '2027-01-31' }, tomorrow).expiry).toBe(
      'EXPIRING',
    );
    expect(project({ ...held, endDate: tomorrow }, '2027-01-02')).toMatchObject(
      { expiry: 'EXPIRED', occupancy: 'OCCUPIED', signing: 'BLOCKED' },
    );
  });

  it('已办理的换房交接在交接日切换，当前写入仍等待实际释放', () => {
    const old = { status: RoomStatus.PENDING_MOVE_OUT, handoverOn: tomorrow };
    expect(project(old)).toMatchObject({
      plan: 'HANDOVER',
      occupancy: 'OCCUPIED',
    });
    expect(project(old, tomorrow)).toMatchObject({
      plan: 'NONE',
      occupancy: 'VACANT',
      signing: 'DIRECT',
    });
    expect(project({ ...old, handoverOn: today }).signing).toBe('BLOCKED');
    expect(historicalRoomDay(tomorrow, { ...old, since: today })).toMatchObject(
      { occupancy: 'VACANT', signing: 'UNKNOWN' },
    );
    expect(historicalRoomDay(today, { ...old, since: tomorrow }).source).toBe(
      'MISSING',
    );
  });
});
