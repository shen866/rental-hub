import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import {
  Apartment,
  ApartmentOperationStatus,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import {
  HistoryImportData,
  HistoryLeaseCommand,
} from '../types/history-row.type';
import { HistoryValidationError, leaseRowLabel } from './history-row.validator';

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
  constructor(private readonly dataSource: DataSource) {}

  /** 校验全部导入数据，返回错误列表（任一错误即阻断导入） */
  async validate(
    data: HistoryImportData,
    _today: Date = new Date(),
  ): Promise<HistoryValidationError[]> {
    const errors: HistoryValidationError[] = [];
    const apartments = await this.loadApartments(data);
    this.assertApartmentsUsable(data.leases, apartments, errors);
    await this.assertTenantNames(data.leases, errors);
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
}
