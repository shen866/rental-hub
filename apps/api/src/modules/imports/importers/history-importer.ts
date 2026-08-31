import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import {
  Meter,
  MeterScope,
  MeterType,
} from '../../apartments/entities/meter.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { Payment } from '../../bills/entities/payment.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { PaymentsService } from '../../bills/services/payments.service';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import {
  HistoryImportCommand,
  UtilityImportLine,
} from '../types/history-row.type';
import { HistoryRowValidator } from '../validators/history-row.validator';

/** 实体创建统计 */
export interface ImportStats {
  [key: string]: number;
  apartments: number;
  rooms: number;
  tenants: number;
  leases: number;
  meters: number;
  meterReadings: number;
  bills: number;
  billItems: number;
  payments: number;
}

/** 历史数据导入器：在事务内完成 upsert */
@Injectable()
export class HistoryImporter {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly validator: HistoryRowValidator,
  ) {}

  /** 执行导入，返回统计 */
  async execute(
    commands: HistoryImportCommand[],
    operatorId: string,
  ): Promise<ImportStats> {
    return this.dataSource.transaction(async (manager) => {
      const stats: ImportStats = {
        apartments: 0,
        rooms: 0,
        tenants: 0,
        leases: 0,
        meters: 0,
        meterReadings: 0,
        bills: 0,
        billItems: 0,
        payments: 0,
      };

      // 预加载现有基础数据，减少重复查询
      const apartments = await this.loadApartments(manager, commands);
      const rooms = await this.loadRooms(manager, commands);
      const tenants = await this.loadTenants(manager, commands);
      const leases = await this.loadLeases(manager, commands);

      for (const command of commands) {
        const apartment = await this.findOrCreateApartment(
          manager,
          apartments,
          command,
          stats,
        );
        const room = await this.findOrCreateRoom(
          manager,
          rooms,
          apartment.id,
          command,
          stats,
        );
        const tenant = await this.findOrCreateTenant(
          manager,
          tenants,
          command,
          stats,
        );
        const lease = await this.findOrCreateLease(
          manager,
          leases,
          room.id,
          tenant.id,
          command,
          stats,
        );

        // 确保房间处于占用状态
        if (room.status === RoomStatus.VACANT) {
          await manager.getRepository(Room).update(room.id, {
            status: RoomStatus.OCCUPIED,
          });
        }

        const waterMeter = await this.findOrCreateMeter(
          manager,
          room.apartmentId,
          room.id,
          MeterType.WATER,
          stats,
        );
        const powerMeter = await this.findOrCreateMeter(
          manager,
          room.apartmentId,
          room.id,
          MeterType.POWER,
          stats,
        );

        // 写入抄表记录
        await this.upsertMeterReading(
          manager,
          waterMeter.id,
          lease.id,
          command.billingDate,
          command.water,
          stats,
        );
        await this.upsertMeterReading(
          manager,
          powerMeter.id,
          lease.id,
          command.billingDate,
          command.power,
          stats,
        );

        // 创建账单
        const bill = await this.findOrCreateBill(
          manager,
          lease.id,
          command,
          stats,
        );

        // 创建收款
        if (command.paidAmount > 0) {
          await this.createPayment(
            manager,
            bill.id,
            command,
            operatorId,
            stats,
          );
        }
      }

      return stats;
    });
  }

  private async loadApartments(
    manager: EntityManager,
    commands: HistoryImportCommand[],
  ): Promise<Apartment[]> {
    const names = [
      ...new Set(commands.map((c) => c.apartmentName.toLowerCase())),
    ];
    if (names.length === 0) return [];
    return manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.name) IN (:...names)', { names })
      .getMany();
  }

  private async loadRooms(
    manager: EntityManager,
    commands: HistoryImportCommand[],
  ): Promise<Room[]> {
    const apartmentNames = [
      ...new Set(commands.map((c) => c.apartmentName.toLowerCase())),
    ];
    const roomNos = [...new Set(commands.map((c) => c.roomNo))];
    if (apartmentNames.length === 0 || roomNos.length === 0) return [];

    const apartments = await manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.name) IN (:...names)', { names: apartmentNames })
      .getMany();
    const apartmentIds = apartments.map((a) => a.id);

    if (apartmentIds.length === 0) return [];
    return manager.getRepository(Room).find({
      where: {
        apartmentId: In(apartmentIds),
        roomNo: In(roomNos),
      },
    });
  }

  private async loadTenants(
    manager: EntityManager,
    commands: HistoryImportCommand[],
  ): Promise<Tenant[]> {
    const phones = [...new Set(commands.map((c) => c.tenantPhone))];
    if (phones.length === 0) return [];
    return manager.getRepository(Tenant).find({
      where: { phone: In(phones) },
    });
  }

  private async loadLeases(
    manager: EntityManager,
    commands: HistoryImportCommand[],
  ): Promise<Lease[]> {
    const phones = [...new Set(commands.map((c) => c.tenantPhone))];
    const roomNos = [...new Set(commands.map((c) => c.roomNo))];
    if (phones.length === 0 || roomNos.length === 0) return [];

    const tenants = await manager.getRepository(Tenant).find({
      where: { phone: In(phones) },
      select: { id: true, phone: true },
    });
    const tenantIds = tenants.map((t) => t.id);
    if (tenantIds.length === 0) return [];

    const apartments = await manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.name) IN (:...names)', {
        names: [...new Set(commands.map((c) => c.apartmentName.toLowerCase()))],
      })
      .getMany();
    const apartmentIds = apartments.map((a) => a.id);
    if (apartmentIds.length === 0) return [];

    const rooms = await manager.getRepository(Room).find({
      where: { apartmentId: In(apartmentIds), roomNo: In(roomNos) },
      select: { id: true },
    });
    const roomIds = rooms.map((r) => r.id);
    if (roomIds.length === 0) return [];

    return manager.getRepository(Lease).find({
      where: {
        roomId: In(roomIds),
        tenantId: In(tenantIds),
        status: In([LeaseStatus.ACTIVE, LeaseStatus.EXPIRED]),
      },
    });
  }

  private async findOrCreateApartment(
    manager: EntityManager,
    cache: Apartment[],
    command: HistoryImportCommand,
    stats: ImportStats,
  ): Promise<Apartment> {
    const name = command.apartmentName.toLowerCase();
    let apartment = cache.find((a) => a.name.toLowerCase() === name);
    if (!apartment) {
      apartment = await manager.getRepository(Apartment).save(
        manager.getRepository(Apartment).create({
          name: command.apartmentName,
          address: '',
        }),
      );
      cache.push(apartment);
      stats.apartments += 1;
    }
    return apartment;
  }

  private async findOrCreateRoom(
    manager: EntityManager,
    cache: Room[],
    apartmentId: string,
    command: HistoryImportCommand,
    stats: ImportStats,
  ): Promise<Room> {
    let room = cache.find(
      (r) => r.apartmentId === apartmentId && r.roomNo === command.roomNo,
    );
    if (!room) {
      room = await manager.getRepository(Room).save(
        manager.getRepository(Room).create({
          apartmentId,
          roomNo: command.roomNo,
          layout: '未知',
          status: RoomStatus.VACANT,
        }),
      );
      cache.push(room);
      stats.rooms += 1;
    }
    return room;
  }

  private async findOrCreateTenant(
    manager: EntityManager,
    cache: Tenant[],
    command: HistoryImportCommand,
    stats: ImportStats,
  ): Promise<Tenant> {
    let tenant = cache.find((t) => t.phone === command.tenantPhone);
    if (!tenant) {
      tenant = await manager.getRepository(Tenant).save(
        manager.getRepository(Tenant).create({
          name: command.tenantName,
          phone: command.tenantPhone,
        }),
      );
      cache.push(tenant);
      stats.tenants += 1;
    }
    return tenant;
  }

  private async findOrCreateLease(
    manager: EntityManager,
    cache: Lease[],
    roomId: string,
    tenantId: string,
    command: HistoryImportCommand,
    stats: ImportStats,
  ): Promise<Lease> {
    let lease = cache.find(
      (l) => l.roomId === roomId && l.tenantId === tenantId,
    );
    if (!lease) {
      lease = await manager.getRepository(Lease).save(
        manager.getRepository(Lease).create({
          roomId,
          tenantId,
          startDate: command.leaseStartDate,
          endDate: command.leaseEndDate,
          rentAmount: command.rentAmount,
          rentCycle: RentCycle.MONTHLY,
          depositAmount: command.rentAmount * 2,
          keyDepositAmount: 0,
          waterUnitPrice: command.water.unitPrice ?? 1,
          powerUnitPrice: command.power.unitPrice ?? 1,
          status: LeaseStatus.ACTIVE,
        }),
      );
      cache.push(lease);
      stats.leases += 1;
    }
    return lease;
  }

  private async findOrCreateMeter(
    manager: EntityManager,
    apartmentId: string,
    roomId: string,
    type: MeterType,
    stats: ImportStats,
  ): Promise<Meter> {
    const repo = manager.getRepository(Meter);
    let meter = await repo.findOne({
      where: { roomId, type },
    });
    if (!meter) {
      meter = await repo.save(
        repo.create({
          scope: MeterScope.ROOM,
          type,
          roomId,
          apartmentId,
          code: `${type === MeterType.WATER ? 'W' : 'P'}-${roomId.slice(0, 8)}`,
          multiplier: 1,
          initialValue: 0,
        }),
      );
      stats.meters += 1;
    }
    return meter;
  }

  private async upsertMeterReading(
    manager: EntityManager,
    meterId: string,
    leaseId: string,
    readingDate: Date,
    line: UtilityImportLine,
    stats: ImportStats,
  ): Promise<void> {
    if (line.currentReading === undefined) return;

    const repo = manager.getRepository(MeterReading);
    const existing = await repo.findOne({
      where: { meterId, readingDate },
    });
    if (existing) {
      existing.value = line.currentReading;
      await repo.save(existing);
    } else {
      await repo.save(
        repo.create({
          meterId,
          leaseId,
          readingDate,
          value: line.currentReading,
        }),
      );
      stats.meterReadings += 1;
    }
  }

  private async findOrCreateBill(
    manager: EntityManager,
    leaseId: string,
    command: HistoryImportCommand,
    stats: ImportStats,
  ): Promise<Bill> {
    const repo = manager.getRepository(Bill);
    let bill = await repo.findOne({
      where: { leaseId, billingDate: command.billingDate },
    });
    if (bill) {
      return bill;
    }

    const dueDate = new Date(command.billingDate);
    dueDate.setDate(dueDate.getDate() + 7);

    bill = repo.create({
      leaseId,
      billingDate: command.billingDate,
      dueDate,
      status: BillStatus.UNPAID,
      source: BillSource.PERIODIC,
      note: command.note,
    });
    bill = await repo.save(bill);
    stats.bills += 1;

    const items: BillItem[] = [];
    items.push(
      manager.getRepository(BillItem).create({
        billId: bill.id,
        category: BillCategory.RENT,
        name: '租金',
        amount: command.rentAmount,
        periodStart: command.billingDate,
        periodEnd: this.endOfMonth(command.billingDate),
      }),
    );

    const waterAmount = this.calculateUtilityAmount(command.water);
    if (waterAmount > 0) {
      items.push(
        manager.getRepository(BillItem).create({
          billId: bill.id,
          category: BillCategory.UTILITY,
          name: '水费',
          amount: waterAmount,
          periodStart: command.billingDate,
          periodEnd: this.endOfMonth(command.billingDate),
        }),
      );
    }

    const powerAmount = this.calculateUtilityAmount(command.power);
    if (powerAmount > 0) {
      items.push(
        manager.getRepository(BillItem).create({
          billId: bill.id,
          category: BillCategory.UTILITY,
          name: '电费',
          amount: powerAmount,
          periodStart: command.billingDate,
          periodEnd: this.endOfMonth(command.billingDate),
        }),
      );
    }

    for (const fee of command.otherFees) {
      items.push(
        manager.getRepository(BillItem).create({
          billId: bill.id,
          category: BillCategory.FEE,
          name: fee.name,
          amount: fee.amount,
          periodStart: command.billingDate,
          periodEnd: this.endOfMonth(command.billingDate),
        }),
      );
    }

    if (items.length > 0) {
      await manager.getRepository(BillItem).save(items);
      stats.billItems += items.length;
    }

    // 回写账单总额
    await this.paymentsService.refreshBillTotals(bill.id, manager);

    return bill;
  }

  private async createPayment(
    manager: EntityManager,
    billId: string,
    command: HistoryImportCommand,
    operatorId: string,
    stats: ImportStats,
  ): Promise<void> {
    const repo = manager.getRepository(Payment);
    const method = command.paymentMethod
      ? this.validator.mapPaymentMethod(command.paymentMethod)
      : PaymentMethod.CASH;

    // 幂等：同一账单同一天同金额视为重复
    const existing = await repo.findOne({
      where: {
        billId,
        amount: command.paidAmount,
        paidAt: command.paidAt,
      },
    });
    if (existing) return;

    await repo.save(
      repo.create({
        billId,
        recordedById: operatorId,
        amount: command.paidAmount,
        discountAmount: 0,
        method: method ?? PaymentMethod.CASH,
        paidAt: command.paidAt,
      }),
    );
    stats.payments += 1;

    await this.paymentsService.refreshBillTotals(billId, manager);
  }

  private calculateUtilityAmount(line: UtilityImportLine): number {
    if (line.amount !== undefined) return line.amount;
    if (
      line.currentReading !== undefined &&
      line.previousReading !== undefined &&
      line.unitPrice !== undefined
    ) {
      return (
        Math.max(0, line.currentReading - line.previousReading) * line.unitPrice
      );
    }
    return 0;
  }

  private endOfMonth(date: Date): Date {
    const d = new Date(date);
    d.setMonth(d.getMonth() + 1);
    d.setDate(d.getDate() - 1);
    return d;
  }
}
