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

/** 上下文校验器：preview/confirm 阶段查库校验（公寓、租客） */
@Injectable()
export class HistoryContextValidator {
  constructor(private readonly dataSource: DataSource) {}

  /** 校验全部导入数据，返回错误列表（任一错误即阻断导入） */
  async validate(data: HistoryImportData): Promise<HistoryValidationError[]> {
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
