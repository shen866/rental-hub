import { BadRequestException, Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { subMoney } from '../../../common/utils/money.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { MetersService } from '../../apartments/meters.service';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import { PaymentsService } from '../../bills/services/payments.service';
import { DepositTransactionType } from '../../leases/entities/deposit-transaction.entity';
import { DepositType } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases/services/deposit.service';
import { FeeType, LeaseFee } from '../../leases/entities/lease-fee.entity';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import {
  HistoryImportData,
  HistoryLeaseCommand,
  HistoryReadingCommand,
} from '../types/history-row.type';
import { dateKeyOf } from '../validators/history-row.validator';

dayjs.extend(utc);

/** 实体创建统计 */
export interface ImportStats {
  [key: string]: number;
  rooms: number;
  tenants: number;
  leases: number;
  deposits: number;
  meters: number;
  meterReadings: number;
  bills: number;
  payments: number;
}

/** 租约条目：导入命令 + 落库租约（isNew=false 表示幂等命中、本次跳过建账） */
interface LeaseEntry {
  command: HistoryLeaseCommand;
  lease: Lease;
  isNew: boolean;
}

/** 导入上下文：预加载缓存 */
interface ImportContext {
  /** lower(公寓名) → 公寓 */
  apartments: Map<string, Apartment>;
  /** `${apartmentId}|${roomNo}` → 房间 */
  rooms: Map<string, Room>;
  /** roomId → 房间 */
  roomById: Map<string, Room>;
  /** 手机号 → 租客 */
  tenants: Map<string, Tenant>;
  /** roomId → 占位租客（缺失租客信息时复用） */
  placeholderTenants: Map<string, Tenant>;
  /** roomId → 该房间全部租约（含本次新建） */
  leasesByRoom: Map<string, Lease[]>;
  /** `${roomId}|${type}` → 表计 */
  meters: Map<string, Meter>;
  /** 按文件顺序的租约条目 */
  entries: LeaseEntry[];
}

/** 数据库 date 列读回后为本地零点，按本地日历还原为 YYYY-MM-DD */
const dbDateKey = (date: Date): string => dayjs(date).format('YYYY-MM-DD');

/** 空统计（全部计数为 0） */
export const emptyStats = (): ImportStats => ({
  rooms: 0,
  tenants: 0,
  leases: 0,
  deposits: 0,
  meters: 0,
  meterReadings: 0,
  bills: 0,
  payments: 0,
});

/**
 * 历史数据导入器：单事务整批落库。
 * 流程：预加载 → 房间/租客/租约（DRAFT）→ 表计/抄表 → 逐房间按 startDate 升序
 * 激活租约 → 押金账单 → BillingEngine 出账 → 全额收款 → 状态翻转。
 */
@Injectable()
export class HistoryImporter {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly billingEngine: BillingEngineService,
    private readonly metersService: MetersService,
    private readonly depositService: DepositService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 执行导入，返回统计；任何失败整体回滚 */
  async execute(
    data: HistoryImportData,
    operatorId: string,
    options: { generateBills?: boolean } = {},
  ): Promise<ImportStats> {
    return this.dataSource.transaction(async (manager) => {
      const stats = emptyStats();
      const context = await this.prepareContext(manager, data, stats);
      await this.importReadings(manager, context, data.readings, stats);
      await this.processRooms(
        manager,
        context,
        operatorId,
        stats,
        options.generateBills ?? true,
      );
      return stats;
    });
  }

  /**
   * 预加载缓存并创建房间/租客/租约（租约先建为 DRAFT，避免触发房间生效租约唯一索引）。
   * 幂等：Lease 业务键 roomId+tenantId+startDate 命中则跳过（不再生成账单）。
   */
  private async prepareContext(
    manager: EntityManager,
    data: HistoryImportData,
    stats: ImportStats,
  ): Promise<ImportContext> {
    const context: ImportContext = {
      apartments: await this.loadApartments(manager, data),
      rooms: new Map(),
      roomById: new Map(),
      tenants: await this.loadTenants(manager, data),
      placeholderTenants: new Map(),
      leasesByRoom: new Map(),
      meters: new Map(),
      entries: [],
    };
    await this.loadRooms(manager, data, context);
    await this.loadLeases(manager, context);
    await this.loadPlaceholderTenants(manager, context);

    for (const command of data.leases) {
      const room = await this.findOrCreateRoom(
        manager,
        context,
        command,
        stats,
      );
      const tenant = await this.findOrCreateTenant(
        manager,
        context,
        command,
        room,
        stats,
      );
      const existing = this.findExistingLease(
        context,
        room.id,
        tenant.id,
        command,
      );
      if (existing) {
        context.entries.push({ command, lease: existing, isNew: false });
        continue;
      }
      const lease = await this.createLease(
        manager,
        context,
        room,
        tenant,
        command,
      );
      await this.createLeaseFees(manager, lease.id, command);
      context.leasesByRoom.get(room.id)!.push(lease);
      context.entries.push({ command, lease, isNew: true });
      stats.leases += 1;
    }
    this.assertNoForeignEffectiveLease(context);
    return context;
  }

  /** 加载涉及公寓（必须已存在，缺失即拒绝整批） */
  private async loadApartments(
    manager: EntityManager,
    data: HistoryImportData,
  ): Promise<Map<string, Apartment>> {
    const names = [
      ...new Set(data.leases.map((l) => l.apartmentName.toLowerCase())),
    ];
    const apartments = names.length
      ? await manager
          .getRepository(Apartment)
          .createQueryBuilder('a')
          .where('LOWER(a.name) IN (:...names)', { names })
          .getMany()
      : [];
    const map = new Map(apartments.map((a) => [a.name.toLowerCase(), a]));
    for (const name of names) {
      if (!map.has(name)) {
        throw new BadRequestException(
          `公寓「${name}」不存在，请先在系统中创建`,
        );
      }
    }
    return map;
  }

  /** 加载涉及租客；已存在但姓名不一致则拒绝整批 */
  private async loadTenants(
    manager: EntityManager,
    data: HistoryImportData,
  ): Promise<Map<string, Tenant>> {
    const phones = [
      ...new Set(data.leases.map((l) => l.tenantPhone).filter(Boolean)),
    ];
    const tenants = phones.length
      ? await manager
          .getRepository(Tenant)
          .find({ where: { phone: In(phones) } })
      : [];
    const map = new Map(tenants.map((t) => [t.phone, t]));
    const nameByPhone = new Map(
      data.leases
        .filter((l) => l.tenantPhone)
        .map((l) => [l.tenantPhone!, l.tenantName ?? ''] as const),
    );
    for (const tenant of tenants) {
      const expected = nameByPhone.get(tenant.phone);
      if (expected && expected !== tenant.name) {
        throw new BadRequestException(
          `手机号 ${tenant.phone} 已存在租客「${tenant.name}」，与导入姓名「${expected}」不一致`,
        );
      }
    }
    return map;
  }

  /** 加载涉及公寓下的已有房间 */
  private async loadRooms(
    manager: EntityManager,
    data: HistoryImportData,
    context: ImportContext,
  ): Promise<void> {
    const apartmentIds = [...context.apartments.values()].map((a) => a.id);
    const roomNos = [...new Set(data.leases.map((l) => l.roomNo))];
    if (apartmentIds.length === 0 || roomNos.length === 0) return;
    const rooms = await manager.getRepository(Room).find({
      where: { apartmentId: In(apartmentIds), roomNo: In(roomNos) },
    });
    for (const room of rooms) {
      context.rooms.set(`${room.apartmentId}|${room.roomNo}`, room);
      context.roomById.set(room.id, room);
    }
  }

  /** 加载涉及房间的已有租约（任意状态，供幂等键匹配与生效冲突检查） */
  private async loadLeases(
    manager: EntityManager,
    context: ImportContext,
  ): Promise<void> {
    const roomIds = [...context.roomById.keys()];
    if (roomIds.length === 0) return;
    const leases = await manager.getRepository(Lease).find({
      where: { roomId: In(roomIds) },
    });
    for (const lease of leases) {
      const group = context.leasesByRoom.get(lease.roomId) ?? [];
      group.push(lease);
      context.leasesByRoom.set(lease.roomId, group);
    }
  }

  /** 加载本次涉及房间已有租约的占位租客，供缺失租客信息时复用 */
  private async loadPlaceholderTenants(
    manager: EntityManager,
    context: ImportContext,
  ): Promise<void> {
    const roomIds = [...context.roomById.keys()];
    if (roomIds.length === 0) return;
    const tenantIds = [
      ...new Set(
        [...context.leasesByRoom.values()]
          .flat()
          .map((lease) => lease.tenantId),
      ),
    ];
    if (tenantIds.length === 0) return;
    const tenants = await manager.getRepository(Tenant).find({
      where: { id: In(tenantIds), isPlaceholder: true },
    });
    const tenantById = new Map(tenants.map((t) => [t.id, t]));
    for (const leases of context.leasesByRoom.values()) {
      for (const lease of leases) {
        const tenant = tenantById.get(lease.tenantId);
        if (tenant) {
          context.placeholderTenants.set(lease.roomId, tenant);
          break;
        }
      }
    }
  }

  /** 房间 upsert：不存在则创建（空置） */
  private async findOrCreateRoom(
    manager: EntityManager,
    context: ImportContext,
    command: HistoryLeaseCommand,
    stats: ImportStats,
  ): Promise<Room> {
    const apartment = context.apartments.get(
      command.apartmentName.toLowerCase(),
    )!;
    const key = `${apartment.id}|${command.roomNo}`;
    let room = context.rooms.get(key);
    if (!room) {
      room = await manager.getRepository(Room).save(
        manager.getRepository(Room).create({
          apartmentId: apartment.id,
          roomNo: command.roomNo,
          layout: '未知',
          status: RoomStatus.VACANT,
        }),
      );
      context.rooms.set(key, room);
      context.roomById.set(room.id, room);
      context.leasesByRoom.set(room.id, []);
      stats.rooms += 1;
    }
    return room;
  }

  /** 租客 upsert：按手机号复用或创建；缺失时按房间复用/创建占位租客 */
  private async findOrCreateTenant(
    manager: EntityManager,
    context: ImportContext,
    command: HistoryLeaseCommand,
    room: Room,
    stats: ImportStats,
  ): Promise<Tenant> {
    if (command.tenantPhone && command.tenantName) {
      let tenant = context.tenants.get(command.tenantPhone);
      if (!tenant) {
        tenant = await manager.getRepository(Tenant).save(
          manager.getRepository(Tenant).create({
            name: command.tenantName,
            phone: command.tenantPhone,
          }),
        );
        context.tenants.set(tenant.phone, tenant);
        stats.tenants += 1;
      }
      return tenant;
    }

    let tenant = context.placeholderTenants.get(room.id);
    if (!tenant) {
      const phone = await this.nextPlaceholderPhone(manager);
      tenant = await manager.getRepository(Tenant).save(
        manager.getRepository(Tenant).create({
          name: this.placeholderTenantName(context, room),
          phone,
          isPlaceholder: true,
        }),
      );
      context.placeholderTenants.set(room.id, tenant);
      stats.tenants += 1;
    }
    return tenant;
  }

  /** 占位租客姓名 */
  private placeholderTenantName(context: ImportContext, room: Room): string {
    const apartment =
      [...context.apartments.values()].find((a) => a.id === room.apartmentId)
        ?.name ?? '';
    return `待补录-${apartment}-${room.roomNo}`;
  }

  /** 生成下一个占位手机号：1990000 + 4 位自增序列 */
  private async nextPlaceholderPhone(manager: EntityManager): Promise<string> {
    const result = await manager
      .getRepository(Tenant)
      .createQueryBuilder('t')
      .select('MAX(CAST(SUBSTRING(t.phone FROM 8) AS INTEGER))', 'max')
      .where('t.phone LIKE :prefix', { prefix: '1990000%' })
      .getRawOne<{ max: string | null }>();
    const max = parseInt(result?.max ?? '0', 10) || 0;
    const next = max + 1;
    if (next > 9999) {
      throw new BadRequestException('占位租客数量已达上限，请补充真实租客信息');
    }
    return `1990000${String(next).padStart(4, '0')}`;
  }

  /** 幂等键匹配：roomId + tenantId + startDate（日历日） */
  private findExistingLease(
    context: ImportContext,
    roomId: string,
    tenantId: string,
    command: HistoryLeaseCommand,
  ): Lease | undefined {
    return (context.leasesByRoom.get(roomId) ?? []).find(
      (lease) =>
        lease.tenantId === tenantId &&
        dbDateKey(lease.startDate) === dateKeyOf(command.startDate),
    );
  }

  /** 创建租约（先 DRAFT，账单生成阶段再置生效） */
  private async createLease(
    manager: EntityManager,
    context: ImportContext,
    room: Room,
    tenant: Tenant,
    command: HistoryLeaseCommand,
  ): Promise<Lease> {
    return manager.getRepository(Lease).save(
      manager.getRepository(Lease).create({
        roomId: room.id,
        tenantId: tenant.id,
        startDate: command.startDate,
        endDate: command.endDate,
        rentAmount: command.rentAmount,
        rentCycle: RentCycle.MONTHLY,
        depositAmount: command.depositAmount,
        keyDepositAmount: command.keyDepositAmount,
        waterUnitPrice: command.waterUnitPrice,
        powerUnitPrice: command.powerUnitPrice,
        note: command.note ?? null,
        status: LeaseStatus.DRAFT,
        autoRenew: true,
      }),
    );
  }

  /** 写租约附加费用（金额 > 0 才写，name 用中文列名） */
  private async createLeaseFees(
    manager: EntityManager,
    leaseId: string,
    command: HistoryLeaseCommand,
  ): Promise<void> {
    const fees: Array<[FeeType, string, number]> = [
      [FeeType.MANAGEMENT, '管理费', command.managementFee],
      [FeeType.SANITATION, '卫生费', command.sanitationFee],
      [FeeType.NETWORK, '网费', command.networkFee],
    ];
    const rows = fees
      .filter(([, , amount]) => amount > 0)
      .map(([type, name, amount]) =>
        manager.getRepository(LeaseFee).create({ leaseId, type, name, amount }),
      );
    if (rows.length > 0) {
      await manager.getRepository(LeaseFee).save(rows);
    }
  }

  /** 房间存在导入之外的生效租约时拒绝（避免违反唯一部分索引 / 误覆盖线上租约） */
  private assertNoForeignEffectiveLease(context: ImportContext): void {
    const importedLeaseIds = new Set(context.entries.map((e) => e.lease.id));
    for (const [roomId, leases] of context.leasesByRoom) {
      const foreign = leases.find(
        (lease) =>
          EFFECTIVE_LEASE_STATUSES.includes(lease.status) &&
          !importedLeaseIds.has(lease.id),
      );
      if (foreign) {
        const room = context.roomById.get(roomId);
        throw new BadRequestException(
          `房间「${room?.roomNo ?? roomId}」已存在生效租约，请先处理后再导入`,
        );
      }
    }
  }

  /** 逐条写入抄表记录：分表按需创建，meterId+readingDate 幂等（存在则更新读数/备注） */
  private async importReadings(
    manager: EntityManager,
    context: ImportContext,
    readings: HistoryReadingCommand[],
    stats: ImportStats,
  ): Promise<void> {
    for (const reading of readings) {
      const room = this.resolveRoom(context, reading);
      const leaseId = this.findLeaseIdAt(context, room.id, reading.readingDate);
      if (reading.waterValue !== undefined) {
        const meter = await this.resolveMeter(
          manager,
          context,
          room.id,
          MeterType.WATER,
          stats,
        );
        await this.upsertReading(
          manager,
          meter.id,
          leaseId,
          reading.readingDate,
          reading.waterValue,
          reading.note,
          stats,
        );
      }
      if (reading.powerValue !== undefined) {
        const meter = await this.resolveMeter(
          manager,
          context,
          room.id,
          MeterType.POWER,
          stats,
        );
        await this.upsertReading(
          manager,
          meter.id,
          leaseId,
          reading.readingDate,
          reading.powerValue,
          reading.note,
          stats,
        );
      }
    }
  }

  /** 定位抄表行对应房间（租约阶段已创建，必存在） */
  private resolveRoom(
    context: ImportContext,
    reading: HistoryReadingCommand,
  ): Room {
    const apartment = context.apartments.get(
      reading.apartmentName.toLowerCase(),
    )!;
    const room = context.rooms.get(`${apartment.id}|${reading.roomNo}`);
    if (!room) {
      throw new BadRequestException(
        `房间「${reading.apartmentName}/${reading.roomNo}」未在租约台账中出现`,
      );
    }
    return room;
  }

  /**
   * 抄表日期落入的租约（同房间按日期匹配），无则 null。
   * 结束日之后的读数：最新一段租约（keeper）到期自动续租转不定期，续租期读数归属 keeper。
   */
  private findLeaseIdAt(
    context: ImportContext,
    roomId: string,
    readingDate: Date,
  ): string | null {
    const dateKey = dateKeyOf(readingDate);
    const entries = context.entries.filter((e) => e.lease.roomId === roomId);
    const within = entries.find(
      (e) =>
        dateKeyOf(e.command.startDate) <= dateKey &&
        dateKey <= dateKeyOf(e.command.endDate),
    );
    if (within) return within.lease.id;

    // 闭区间外：仅当读数落在最新一段（keeper）结束日之后，才归属续租后的 keeper
    const keeper = [...entries].sort(
      (a, b) => a.command.startDate.getTime() - b.command.startDate.getTime(),
    )[entries.length - 1];
    if (!keeper) return null;
    const keeperEnd = dateKeyOf(keeper.command.endDate);
    const keeperStart = dateKeyOf(keeper.command.startDate);
    if (dateKey > keeperEnd && dateKey >= keeperStart) {
      return keeper.lease.id;
    }
    return null;
  }

  /** 解析房间分表，不存在则按需创建 */
  private async resolveMeter(
    manager: EntityManager,
    context: ImportContext,
    roomId: string,
    type: MeterType,
    stats: ImportStats,
  ): Promise<Meter> {
    const key = `${roomId}|${type}`;
    const cached = context.meters.get(key);
    if (cached) return cached;
    const existing = await this.metersService.findRoomMeter(
      roomId,
      type,
      manager,
    );
    const meter =
      existing ??
      (await this.metersService.findOrCreateRoomMeter(roomId, type, manager));
    if (!existing) stats.meters += 1;
    context.meters.set(key, meter);
    return meter;
  }

  /** 抄表记录 upsert：同表计同日期存在则更新读数与备注 */
  private async upsertReading(
    manager: EntityManager,
    meterId: string,
    leaseId: string | null,
    readingDate: Date,
    value: number,
    note: string | undefined,
    stats: ImportStats,
  ): Promise<void> {
    const repo = manager.getRepository(MeterReading);
    const existing = await repo.findOne({ where: { meterId, readingDate } });
    if (existing) {
      await repo.update(existing.id, { value, note: note ?? null });
      return;
    }
    await repo.save(
      repo.create({ meterId, leaseId, readingDate, value, note: note ?? null }),
    );
    stats.meterReadings += 1;
  }

  /**
   * 逐房间处理：按 startDate 升序，逐段激活租约 →（如需要）生成押金/周期账单并收款 →
   * 非最新段随即置 TERMINATED，保证同房间任意时刻最多一份生效租约（唯一部分索引）。
   */
  private async processRooms(
    manager: EntityManager,
    context: ImportContext,
    operatorId: string,
    stats: ImportStats,
    generateBills: boolean,
  ): Promise<void> {
    const todayKey = dayjs.utc().format('YYYY-MM-DD');
    const entriesByRoom = new Map<string, LeaseEntry[]>();
    for (const entry of context.entries) {
      const group = entriesByRoom.get(entry.lease.roomId) ?? [];
      group.push(entry);
      entriesByRoom.set(entry.lease.roomId, group);
    }
    for (const [roomId, entries] of entriesByRoom) {
      const sorted = [...entries].sort(
        (a, b) => a.command.startDate.getTime() - b.command.startDate.getTime(),
      );
      const keeper = sorted[sorted.length - 1];
      // 最新一段结束日已到且尚未续租 → 自动续租（转不定期）；结束日未到则保持固定期限生效
      const keeperEnded = dateKeyOf(keeper.command.endDate) < todayKey;
      const alreadyOpenEnded = keeper.lease.endDate === null;
      const shouldAutoRenew = keeperEnded && !alreadyOpenEnded;

      for (const entry of sorted) {
        if (entry.isNew) {
          await this.activateAndBill(
            manager,
            context,
            entry,
            operatorId,
            stats,
            generateBills,
          );
        }
        if (entry === keeper) continue;
        // 非最新段：视为提前退租，置 TERMINATED
        await this.flipLeaseStatus(manager, entry, false);
      }

      if (shouldAutoRenew) {
        await this.autoRenewImportedLease(
          manager,
          keeper,
          operatorId,
          stats,
          generateBills,
        );
      } else {
        // 未到期或已是不定期（续租后重导）→ 保持生效（ACTIVE）
        await this.flipLeaseStatus(
          manager,
          keeper,
          !keeperEnded || alreadyOpenEnded,
        );
      }

      // 房间占用：最新一段未到期或已自动续租（不定期）→ 占用
      await this.flipRoomStatus(
        manager,
        context,
        roomId,
        !keeperEnded || alreadyOpenEnded || shouldAutoRenew,
      );
    }
  }

  /**
   * 激活租约；generateBills 为 true 时再生成押金账单 + 历史周期账单并全额收款，
   * 为 false 时仅记录押金（不生成账单，收款情况未知保持 UNPAID）。
   */
  private async activateAndBill(
    manager: EntityManager,
    context: ImportContext,
    entry: LeaseEntry,
    operatorId: string,
    stats: ImportStats,
    generateBills: boolean,
  ): Promise<void> {
    await manager
      .getRepository(Lease)
      .update(entry.lease.id, { status: LeaseStatus.ACTIVE });

    const lease = await manager.getRepository(Lease).findOneOrFail({
      where: { id: entry.lease.id },
      relations: { fees: true },
    });
    // 引擎按 dayjs.utc 解析日期；用命令日期覆盖 DB 回读值，保证日历日不受会话时区影响
    lease.startDate = entry.command.startDate;
    lease.endDate = entry.command.endDate;

    if (!generateBills) {
      stats.deposits += await this.recordDeposits(
        manager,
        lease,
        entry.command,
        operatorId,
      );
      return;
    }

    const depositBills = await this.createDepositBills(
      manager,
      lease,
      entry.command,
    );
    stats.deposits += depositBills;
    stats.bills += depositBills;
    const generated = await this.billingEngine.generateLeaseBills(
      lease,
      { skipIncompleteBills: true },
      manager,
    );
    stats.bills += generated.length;
    stats.payments += await this.payAllBills(manager, lease.id, operatorId);
  }

  /** 仅记录押金（不生成账单）：金额 > 0 才创建并写入已收流水（历史收款视为已收），返回押金记录数 */
  private async recordDeposits(
    manager: EntityManager,
    lease: Lease,
    command: HistoryLeaseCommand,
    operatorId: string,
  ): Promise<number> {
    const entries: Array<[DepositType, number]> = [
      [DepositType.ROOM, command.depositAmount],
      [DepositType.KEY, command.keyDepositAmount],
    ];
    const rows = entries.filter(([, amount]) => amount > 0);
    for (const [type, amount] of rows) {
      const deposit = await this.depositService.create(
        { leaseId: lease.id, type, amount },
        manager,
      );
      await this.depositService.recordTransaction(
        {
          depositId: deposit.id,
          type: DepositTransactionType.CHARGE,
          amount,
          operatorId,
          note: '历史数据导入（视为已收）',
        },
        manager,
      );
    }
    return rows.length;
  }

  /** 创建房间/钥匙押金账单（金额 > 0 才创建），返回押金账单数 */
  private async createDepositBills(
    manager: EntityManager,
    lease: Lease,
    command: HistoryLeaseCommand,
  ): Promise<number> {
    let count = 0;
    if (command.depositAmount > 0) {
      await this.billingEngine.createDepositBill(
        lease,
        DepositType.ROOM,
        command.depositAmount,
        manager,
      );
      count += 1;
    }
    if (command.keyDepositAmount > 0) {
      await this.billingEngine.createDepositBill(
        lease,
        DepositType.KEY,
        command.keyDepositAmount,
        manager,
      );
      count += 1;
    }
    return count;
  }

  /** 对租约全部未结清账单按剩余应收全额收款（方式：其他，收款日 = 出账日） */
  private async payAllBills(
    manager: EntityManager,
    leaseId: string,
    operatorId: string,
  ): Promise<number> {
    const bills = await manager.getRepository(Bill).find({
      where: {
        leaseId,
        status: Not(In([BillStatus.VOID, BillStatus.PAID])),
      },
      order: { billingDate: 'ASC' },
    });
    let count = 0;
    for (const bill of bills) {
      const remaining = subMoney(bill.totalAmount, bill.paidAmount);
      if (remaining <= 0) continue;
      if (bill.status === BillStatus.PENDING) {
        throw new BadRequestException('存在待抄表账单，不能收款');
      }
      await this.paymentsService.recordBillPayment(
        bill.id,
        operatorId,
        {
          amount: remaining,
          method: PaymentMethod.OTHER,
          paidAt: bill.billingDate,
          note: '历史数据导入',
        },
        manager,
      );
      count += 1;
    }
    return count;
  }

  /** 租约状态翻转：最新一段且未到期保持 ACTIVE，其余置 TERMINATED */
  private async flipLeaseStatus(
    manager: EntityManager,
    entry: LeaseEntry,
    keepEffective: boolean,
  ): Promise<void> {
    if (keepEffective) {
      if (entry.lease.status !== LeaseStatus.ACTIVE) {
        await manager
          .getRepository(Lease)
          .update(entry.lease.id, { status: LeaseStatus.ACTIVE });
      }
      return;
    }
    const isEffective = EFFECTIVE_LEASE_STATUSES.includes(entry.lease.status);
    if (entry.isNew || isEffective) {
      await manager.getRepository(Lease).update(entry.lease.id, {
        status: LeaseStatus.TERMINATED,
        terminatedAt: new Date(),
      });
    }
  }

  /**
   * 最新一段租约结束日已到 → 自动续租（转不定期）：
   * 清空 endDate（原结束日落 originalEndDate 留痕）、保持 ACTIVE、记录域事件，
   * 并补出续租期（结束日之后）的账单并记为已收（历史账期幂等跳过）。
   */
  private async autoRenewImportedLease(
    manager: EntityManager,
    keeper: LeaseEntry,
    operatorId: string,
    stats: ImportStats,
    generateBills: boolean,
  ): Promise<void> {
    const leaseId = keeper.lease.id;
    await manager.getRepository(Lease).update(leaseId, {
      status: LeaseStatus.ACTIVE,
      endDate: null,
      originalEndDate: keeper.command.endDate,
      autoRenewedAt: new Date(),
      terminatedAt: null,
    });
    await this.outbox.record(
      {
        eventType: DomainEventType.LeaseAutoRenewed,
        aggregateType: AggregateType.Lease,
        aggregateId: leaseId,
        payload: { leaseId },
      },
      manager,
    );

    if (!generateBills) return;

    // 补出续租期账单（endDate 已清空 → 出账到今天；历史账期幂等跳过）并记为已收
    const lease = await manager.getRepository(Lease).findOneOrFail({
      where: { id: leaseId },
      relations: { fees: true },
    });
    lease.startDate = keeper.command.startDate;
    lease.endDate = null;
    const generated = await this.billingEngine.generateLeaseBills(
      lease,
      { skipIncompleteBills: true },
      manager,
    );
    stats.bills += generated.length;
    stats.payments += await this.payAllBills(manager, leaseId, operatorId);
  }

  /** 房间状态翻转：有生效租约则占用，无则恢复空置 */
  private async flipRoomStatus(
    manager: EntityManager,
    context: ImportContext,
    roomId: string,
    occupies: boolean,
  ): Promise<void> {
    const room = context.roomById.get(roomId);
    if (!room) return;
    if (occupies && room.status === RoomStatus.VACANT) {
      await manager
        .getRepository(Room)
        .update(roomId, { status: RoomStatus.OCCUPIED });
    } else if (!occupies && room.status === RoomStatus.OCCUPIED) {
      await manager
        .getRepository(Room)
        .update(roomId, { status: RoomStatus.VACANT });
    }
  }
}
