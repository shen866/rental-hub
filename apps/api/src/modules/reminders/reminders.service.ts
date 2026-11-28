import { PERMISSIONS, hasPermission } from '../identity/permissions.constants';
import { Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import { DataSource, In, LessThan, LessThanOrEqual, Not, Raw } from 'typeorm';
import { businessDateStart, startOfDay } from '../../common/utils/date.util';
import { Bill, BillStatus } from '../bills/entities/bill.entity';
import { isBillOverdue, MeterReadingsService } from '../bills';
import { ApartmentStatus } from '../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
  LeaseStatus,
} from '../leases/entities/lease.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../master-leases/entities/master-lease.entity';
import { ReminderItemDto, ReminderType } from './reminder.dto';
import { SystemSettingsService } from '../setup';

@Injectable()
export class RemindersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: SystemSettingsService,
    private readonly meterReadings: MeterReadingsService,
  ) {}

  /** 按调用者的查看权限查询对应业务待办，按紧急程度排序。 */
  async list(permissions: string[]): Promise<ReminderItemDto[]> {
    const allowed = (permission: string) =>
      hasPermission(permissions, permission);
    const today = startOfDay(businessDateStart());
    const { meterReadingReminderDays } =
      await this.settings.getSystemSettings();
    const [
      firstPayments,
      bills,
      leases,
      masters,
      rooms,
      plannedLeases,
      readings,
    ] = await Promise.all([
      allowed(PERMISSIONS.LEASE_VIEW)
        ? this.dataSource.getRepository(Lease).find({
            where: { status: LeaseStatus.PENDING_PAYMENT },
            relations: { room: true, tenant: true },
          })
        : [],
      allowed(PERMISSIONS.BILL_VIEW)
        ? this.dataSource.getRepository(Bill).find({
            where: {
              status: In([
                BillStatus.UNPAID,
                BillStatus.PARTIAL,
                BillStatus.PENDING,
              ]),
              dueDate: LessThan(today.toDate()),
              lease: { status: Not(LeaseStatus.HANDED_OVER) },
            },
            relations: { lease: { room: true, tenant: true } },
          })
        : [],
      allowed(PERMISSIONS.LEASE_VIEW)
        ? this.dataSource.getRepository(Lease).find({
            where: {
              status: LeaseStatus.ACTIVE,
              endDate: LessThanOrEqual(today.add(30, 'day').toDate()),
            },
            relations: { room: true, tenant: true },
          })
        : [],
      allowed(PERMISSIONS.MASTER_LEASE_VIEW)
        ? this.dataSource.getRepository(MasterLease).find({
            where: {
              status: MasterLeaseStatus.ACTIVE,
              endDate: LessThanOrEqual(today.add(90, 'day').toDate()),
            },
            relations: { apartment: true },
          })
        : [],
      allowed(PERMISSIONS.ROOM_VIEW)
        ? this.dataSource.getRepository(Room).find({
            where: {
              apartment: { status: Not(ApartmentStatus.CLOSED) },
              status: RoomStatus.VACANT,
              vacantSince: LessThanOrEqual(today.subtract(15, 'day').toDate()),
            },
            relations: { apartment: true },
          })
        : [],
      allowed(PERMISSIONS.LEASE_VIEW)
        ? this.dataSource.getRepository(Lease).find({
            where: {
              status: In(EFFECTIVE_LEASE_STATUSES),
              checkoutPlan: Raw(
                (column) => `(${column}) ->> 'terminateDate' <= :today`,
                {
                  today: today.format('YYYY-MM-DD'),
                },
              ),
            },
            relations: { room: true, tenant: true },
          })
        : [],
      allowed(PERMISSIONS.BILL_VIEW)
        ? this.meterReadings.listTasks({
            pageSize: 1000,
            upcomingDays: meterReadingReminderDays,
          })
        : { items: [] },
    ]);

    const items: ReminderItemDto[] = [];
    for (const lease of firstPayments)
      items.push({
        id: `first-payment-${lease.id}`,
        type: ReminderType.FIRST_PAYMENT,
        level: 3,
        windowDays: null,
        title: `${lease.room.roomNo} · ${lease.tenant.name}`,
        description: '首期款待确认，到账核销后租约才会生效',
        path: `/leases/${lease.id}`,
        dueDate: lease.reservedUntil ?? null,
        metadata: { leaseId: lease.id },
      });
    for (const bill of bills) {
      if (!bill.dueDate || !isBillOverdue(bill, today.toDate())) continue;
      const days = today.diff(startOfDay(bill.dueDate), 'day');
      const level = days >= 15 ? 3 : days >= 7 ? 2 : days >= 3 ? 1 : 0;
      items.push({
        id: `overdue-${bill.id}`,
        type: ReminderType.OVERDUE,
        level,
        windowDays: level === 3 ? 15 : level === 2 ? 7 : level === 1 ? 3 : null,
        title: `${bill.lease.room.roomNo} · ${bill.lease.tenant.name ?? '待补录租客'}`,
        description: `账单逾期 ${days} 天，待收 ¥${((bill.confirmedAmount ?? 0) - bill.paidAmount).toFixed(2)}`,
        path: `/bills/${bill.id}`,
        dueDate: bill.dueDate,
        metadata: { billId: bill.id, overdueDays: days },
      });
    }
    for (const lease of leases) {
      if (!lease.endDate) continue;
      const days = today.diff(startOfDay(lease.endDate), 'day') * -1;
      if (days < 0 || days > 30) continue;
      items.push({
        id: `lease-expiring-${lease.id}`,
        type: ReminderType.LEASE_EXPIRING,
        level: days <= 7 ? 2 : 1,
        windowDays: days <= 7 ? 7 : 30,
        title: `${lease.room.roomNo} · ${lease.tenant.name}`,
        description: `${days} 天后租约到期`,
        path: `/leases/${lease.id}`,
        dueDate: lease.endDate,
        metadata: { leaseId: lease.id },
      });
    }
    for (const master of masters) {
      const days = today.diff(startOfDay(master.endDate), 'day') * -1;
      if (days < 0 || days > 90) continue;
      const conflicts = allowed(PERMISSIONS.LEASE_VIEW)
        ? await this.dataSource.getRepository(Lease).find({
            where: {
              room: { apartmentId: master.apartmentId },
              status: In([LeaseStatus.ACTIVE, LeaseStatus.EXPIRED]),
            },
            relations: { room: true, tenant: true },
          })
        : [];
      const conflictingLeases = conflicts.filter(
        (lease) =>
          !lease.endDate ||
          !startOfDay(lease.endDate).isBefore(
            startOfDay(master.endDate).subtract(90, 'day'),
            'day',
          ),
      );
      items.push({
        id: `master-expiring-${master.id}`,
        type: ReminderType.MASTER_EXPIRING,
        level: days <= 30 ? 3 : 1,
        windowDays: days <= 30 ? 30 : 90,
        title: `${master.apartment.name} · 拿房合同${days} 天后到期`,
        description: conflictingLeases.length
          ? `${conflictingLeases.length} 份下游合同需要先核对续租边界`
          : '请及时办理上游续租或退出',
        path: `/master-leases/${master.id}`,
        dueDate: master.endDate,
        metadata: {
          masterLeaseId: master.id,
          conflicts: conflictingLeases.map((lease) => ({
            leaseId: lease.id,
            roomNo: lease.room.roomNo,
            tenantName: lease.tenant.name,
            endDate: lease.endDate,
          })),
        },
      });
    }
    for (const room of rooms) {
      const days = today.diff(dayjs.utc(room.vacantSince), 'day');
      items.push({
        id: `vacancy-${room.id}`,
        type: ReminderType.LONG_VACANCY,
        level: days >= 30 ? 2 : 1,
        windowDays: 15,
        title: `${room.apartment.name} · ${room.roomNo}`,
        description: `已空置 ${days} 天`,
        path: `/apartments/${room.apartmentId}`,
        dueDate: room.vacantSince ?? null,
        metadata: { roomId: room.id, vacantDays: days },
      });
    }
    for (const lease of plannedLeases) {
      if (!lease.checkoutPlan) continue;
      items.push({
        id: `checkout-${lease.id}`,
        type: ReminderType.CHECKOUT_PENDING,
        level: 3,
        windowDays: null,
        title: `${lease.room.roomNo} · ${lease.tenant.name}`,
        description: '已到约定退租日，待办理退租结算',
        path: `/leases/${lease.id}`,
        dueDate: startOfDay(lease.checkoutPlan.terminateDate).toDate(),
        metadata: { leaseId: lease.id },
      });
    }
    for (const task of readings.items)
      items.push({
        id: `reading-${task.taskId}`,
        type: ReminderType.METER_READING,
        level: 1,
        windowDays: meterReadingReminderDays,
        title: `${task.apartmentName} · ${task.roomNo}`,
        description: `${task.month} 水电读数待录入`,
        path: '/meter-readings',
        dueDate: task.billingDate,
        metadata: { leaseId: task.leaseId, month: task.month },
      });
    return items.sort(
      (a, b) =>
        b.level - a.level ||
        String(a.dueDate ?? '').localeCompare(String(b.dueDate ?? '')),
    );
  }
}
