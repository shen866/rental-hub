import { Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, In } from 'typeorm';
import {
  Apartment,
  ApartmentOperationStatus,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import {
  Meter,
  MeterScope,
  MeterType,
} from '../../apartments/entities/meter.entity';
import { Room } from '../../apartments/entities/room.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import {
  HistoryImportData,
  HistoryLeaseCommand,
} from '../types/history-row.type';
import {
  dateKeyOf,
  HistoryValidationError,
  leaseRowLabel,
  roomKeyOf,
} from './history-row.validator';

dayjs.extend(utc);

/** 找 ≤ date 的最近读数日期（YYYY-MM-DD 字符串可直接按字典序比较） */
const latestAtOrBefore = (dates: string[], date: string): string | null => {
  let latest: string | null = null;
  for (const candidate of dates) {
    if (candidate <= date && (latest === null || candidate > latest)) {
      latest = candidate;
    }
  }
  return latest;
};

/**
 * 校验一个出账日后付周期的读数覆盖（纯函数，与 BillingEngine 的读数查找逻辑对齐）：
 * 周期起、止边界各需存在「≤ 该日期的最近一条读数」，且起止不能是同一条记录。返回缺失描述列表。
 */
export const findCoverageGaps = (
  periodStart: string,
  periodEnd: string,
  waterDates: string[],
  powerDates: string[],
): string[] => {
  const gaps: string[] = [];
  const sources: Array<[string, string[]]> = [
    ['水表', waterDates],
    ['电表', powerDates],
  ];
  for (const [label, dates] of sources) {
    const startReading = latestAtOrBefore(dates, periodStart);
    const endReading = latestAtOrBefore(dates, periodEnd);
    if (!startReading || !endReading || startReading === endReading) {
      gaps.push(`${label}读数不齐（后付周期 ${periodStart} ~ ${periodEnd}）`);
    }
  }
  return gaps;
};

/** 上下文校验器：preview/confirm 阶段查库校验（公寓、租客、读数覆盖） */
@Injectable()
export class HistoryContextValidator {
  constructor(
    private readonly dataSource: DataSource,
    private readonly billingEngine: BillingEngineService,
  ) {}

  /** 校验全部导入数据，返回错误列表（任一错误即阻断导入） */
  async validate(
    data: HistoryImportData,
    today: Date = new Date(),
  ): Promise<HistoryValidationError[]> {
    const errors: HistoryValidationError[] = [];
    const apartments = await this.loadApartments(data);
    this.assertApartmentsUsable(data.leases, apartments, errors);
    await this.assertTenantNames(data.leases, errors);
    await this.assertReadingCoverage(data, apartments, today, errors);
    return errors;
  }

  /** 按名称（忽略大小写）加载涉及公寓 */
  private async loadApartments(
    data: HistoryImportData,
  ): Promise<Map<string, Apartment>> {
    const names = [
      ...new Set(data.leases.map((lease) => lease.apartmentName.toLowerCase())),
    ];
    if (names.length === 0) return new Map();
    const apartments = await this.dataSource
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.name) IN (:...names)', { names })
      .getMany();
    return new Map(apartments.map((a) => [a.name.toLowerCase(), a]));
  }

  /** 公寓必须已存在且状态正常（已交付、正常经营） */
  private assertApartmentsUsable(
    leases: HistoryLeaseCommand[],
    apartments: Map<string, Apartment>,
    errors: HistoryValidationError[],
  ): void {
    const reported = new Set<string>();
    for (const lease of leases) {
      const key = lease.apartmentName.toLowerCase();
      if (reported.has(key)) continue;
      const apartment = apartments.get(key);
      if (!apartment) {
        errors.push({
          row: leaseRowLabel(lease.rowNumber),
          column: '公寓名称',
          message: `公寓「${lease.apartmentName}」不存在，请先在系统中创建`,
        });
      } else if (
        apartment.status !== ApartmentStatus.DELIVERED ||
        apartment.operationStatus !== ApartmentOperationStatus.NORMAL
      ) {
        errors.push({
          row: leaseRowLabel(lease.rowNumber),
          column: '公寓名称',
          message: `公寓「${lease.apartmentName}」状态非正常（${apartment.status}/${apartment.operationStatus}），无法导入`,
        });
      }
      reported.add(key);
    }
  }

  /** 已存在租客的姓名必须与导入一致（空手机号跳过） */
  private async assertTenantNames(
    leases: HistoryLeaseCommand[],
    errors: HistoryValidationError[],
  ): Promise<void> {
    const phones = [
      ...new Set(leases.map((lease) => lease.tenantPhone).filter(Boolean)),
    ];
    if (phones.length === 0) return;
    const tenants = await this.dataSource.getRepository(Tenant).find({
      where: { phone: In(phones) },
    });
    const tenantByPhone = new Map(tenants.map((t) => [t.phone, t]));
    const reported = new Set<string>();
    for (const lease of leases) {
      if (!lease.tenantPhone || reported.has(lease.tenantPhone)) continue;
      const tenant = tenantByPhone.get(lease.tenantPhone);
      if (tenant && tenant.name !== (lease.tenantName ?? '')) {
        errors.push({
          row: leaseRowLabel(lease.rowNumber),
          column: '租客姓名',
          message: `手机号 ${lease.tenantPhone} 已存在租客「${tenant.name}」，与导入姓名「${lease.tenantName ?? ''}」不一致`,
        });
      }
      reported.add(lease.tenantPhone);
    }
  }

  /**
   * 读数覆盖校验：对每段裁剪后租约，推算 ≤ 今天的出账日序列；
   * 每个非首期出账日的后付周期起止边界都必须有读数（候选 = 导入读数 ∪ 库中已有读数）。
   */
  private async assertReadingCoverage(
    data: HistoryImportData,
    apartments: Map<string, Apartment>,
    today: Date,
    errors: HistoryValidationError[],
  ): Promise<void> {
    const candidateDates = await this.collectCandidateDates(data, apartments);
    for (const lease of data.leases) {
      const roomKey = roomKeyOf(lease.apartmentName, lease.roomNo);
      const candidates = candidateDates.get(roomKey) ?? {
        water: [],
        power: [],
      };
      this.assertLeaseCoverage(lease, candidates, today, errors);
    }
  }

  /** 汇总各房间水/电读数日期候选集（导入数据 ∪ 库中已有读数） */
  private async collectCandidateDates(
    data: HistoryImportData,
    apartments: Map<string, Apartment>,
  ): Promise<Map<string, { water: string[]; power: string[] }>> {
    const result = new Map<string, { water: string[]; power: string[] }>();
    const ensure = (key: string) => {
      if (!result.has(key)) result.set(key, { water: [], power: [] });
      return result.get(key)!;
    };
    for (const reading of data.readings) {
      const entry = ensure(roomKeyOf(reading.apartmentName, reading.roomNo));
      const dateKey = dateKeyOf(reading.readingDate);
      if (reading.waterValue !== undefined) entry.water.push(dateKey);
      if (reading.powerValue !== undefined) entry.power.push(dateKey);
    }

    const dbDates = await this.loadExistingReadingDates(data, apartments);
    for (const [roomKey, dates] of dbDates) {
      const entry = ensure(roomKey);
      entry.water.push(...dates.water);
      entry.power.push(...dates.power);
    }
    return result;
  }

  /** 查询涉及房间已有分表的读数日期（::text 取出精确日历日，避开驱动时区解析） */
  private async loadExistingReadingDates(
    data: HistoryImportData,
    apartments: Map<string, Apartment>,
  ): Promise<Map<string, { water: string[]; power: string[] }>> {
    const roomKeys = data.leases.map((lease) => ({
      key: roomKeyOf(lease.apartmentName, lease.roomNo),
      apartmentId: apartments.get(lease.apartmentName.toLowerCase())?.id,
      roomNo: lease.roomNo,
    }));
    const apartmentIds = [
      ...new Set(
        roomKeys.map((r) => r.apartmentId).filter((id): id is string => !!id),
      ),
    ];
    if (apartmentIds.length === 0) return new Map();

    const rooms = await this.dataSource.getRepository(Room).find({
      where: { apartmentId: In(apartmentIds) },
    });
    const apartmentById = new Map(
      [...apartments.values()].map((a) => [a.id, a] as const),
    );
    /** roomId → 导入侧房间分组键 */
    const keyOfRoomId = new Map(
      rooms.map((room) => {
        const apartmentName = apartmentById.get(room.apartmentId)?.name ?? '';
        return [room.id, roomKeyOf(apartmentName, room.roomNo)] as const;
      }),
    );
    const roomIds = rooms.map((room) => room.id);
    if (roomIds.length === 0) return new Map();

    const meters = await this.dataSource.getRepository(Meter).find({
      where: { scope: MeterScope.ROOM, roomId: In(roomIds) },
    });
    const meterIds = meters.map((meter) => meter.id);
    const result = new Map<string, { water: string[]; power: string[] }>();
    if (meterIds.length === 0) return result;

    const meterById = new Map(meters.map((meter) => [meter.id, meter]));
    const rows: Array<{ meterId: string; date: string }> = await this.dataSource
      .getRepository(MeterReading)
      .createQueryBuilder('r')
      .select('r."meterId"', 'meterId')
      .addSelect('r."readingDate"::text', 'date')
      .where('r."meterId" IN (:...meterIds)', { meterIds })
      .getRawMany();

    for (const row of rows) {
      const meter = meterById.get(row.meterId);
      const roomKey = meter?.roomId ? keyOfRoomId.get(meter.roomId) : undefined;
      if (!meter || !roomKey) continue;
      if (!result.has(roomKey)) result.set(roomKey, { water: [], power: [] });
      const entry = result.get(roomKey)!;
      if (meter.type === MeterType.WATER) entry.water.push(row.date);
      else entry.power.push(row.date);
    }
    return result;
  }

  /** 校验单段租约的读数覆盖（复用 BillingEngine 的纯函数推算出账日与账期） */
  private assertLeaseCoverage(
    command: HistoryLeaseCommand,
    candidates: { water: string[]; power: string[] },
    today: Date,
    errors: HistoryValidationError[],
  ): void {
    const leaseLike = {
      startDate: command.startDate,
      endDate: command.endDate,
      rentCycle: RentCycle.MONTHLY,
      status: LeaseStatus.ACTIVE,
    } as Lease;
    const billingDates = this.billingEngine.getBillingDatesThrough(
      leaseLike,
      today,
    );
    for (const billingDate of billingDates.slice(1)) {
      const periods = this.billingEngine.calculateBillingPeriods(
        leaseLike,
        billingDate,
      );
      const gaps = findCoverageGaps(
        dateKeyOf(periods.postpaid.start),
        dateKeyOf(periods.postpaid.end),
        candidates.water,
        candidates.power,
      );
      for (const gap of gaps) {
        errors.push({
          row: leaseRowLabel(command.rowNumber),
          column: '抄表记录',
          message: `房间「${command.apartmentName}/${command.roomNo}」出账日 ${dateKeyOf(billingDate)} ${gap}`,
        });
      }
    }
  }
}
