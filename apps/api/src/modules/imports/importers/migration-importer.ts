import { checkSourceBillIds } from '../validators/source-bill.validator';
import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import {
  Apartment,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import type { MigrationBatchRows } from '../types/migration-batch.type';
import type { ImportBatchRow, ImportRowError } from '../types/history-row.type';
import {
  APARTMENTS_SHEET,
  LEASES_SHEET,
  OPENING_BILLS_SHEET,
  ROOMS_SHEET,
} from '../types/migration-sheet.type';
import { OperationImporter } from './operation-importer';
import { normalizeApartmentCode } from '../validators/migration-cross-sheet.validator';
import { ApartmentMasterLeaseImporter } from './apartment-master-lease-importer';
import {
  HistoryImporter,
  type LeaseApartmentResolution,
} from './history-importer';
import type { ApartmentImportRow } from '../types/apartment-row.type';
import type { MigrationBatchResult } from '../types/migration-batch.type';
import type { ImportRowWarning } from '../types/history-row.type';

/**
 * 合并迁入编排器：单 Excel 双工作表（公寓台账 + 租约台账）一个批次。
 * check 先公寓 DB 校验、再租约 DB 校验（跨表编号关联在租约校验内按
 * 「同文件公寓行优先、DB apartments.code 兜底」解析）；execute 在
 * 同一事务内先落公寓（接管、启用经营）构建编号映射，再落租约。
 */
@Injectable()
export class MigrationImporter {
  constructor(
    private readonly apartmentImporter: ApartmentMasterLeaseImporter,
    private readonly historyImporter: HistoryImporter,
    private readonly operationImporter: OperationImporter,
  ) {}

  /** 数据库约束校验（只读）：聚合公寓与租约两类错误（按工作表定位），全部通过方可提交 */
  async check(
    manager: EntityManager,
    rows: MigrationBatchRows,
  ): Promise<ImportRowError[]> {
    const apartmentErrors = await this.apartmentImporter.check(
      manager,
      rows.apartments,
    );
    const leaseErrors = await this.historyImporter.check(
      manager,
      rows.leases,
      (m, row) => this.resolveLeaseApartment(m, rows.apartments, row),
    );
    const operationErrors = this.operationImporter.check(
      rows.rooms ?? [],
      rows.openingBills ?? [],
    );
    return [
      ...this.checkOccupancy(rows),
      ...(await checkSourceBillIds(manager, rows.openingBills ?? [])),
      ...apartmentErrors.map((error): ImportRowError => ({
        ...error,
        sheet: APARTMENTS_SHEET,
      })),
      ...operationErrors.map((error): ImportRowError => ({
        ...error,
        sheet: error.sheet === ROOMS_SHEET ? ROOMS_SHEET : OPENING_BILLS_SHEET,
      })),
      ...leaseErrors.map((error): ImportRowError => ({
        ...error,
        sheet: LEASES_SHEET,
      })),
    ];
  }

  /** 已租单元必须与在住租约成对迁移，避免导入后占用与合同不一致。 */
  private checkOccupancy(rows: MigrationBatchRows): ImportRowError[] {
    const roomKey = (code?: string, roomNo?: string) =>
      JSON.stringify([code?.toLowerCase(), roomNo]);
    const leased = new Set(
      rows.leases.map((l) => roomKey(l.apartmentCode, l.roomNo)),
    );
    return (rows.rooms ?? [])
      .filter((room) => {
        const hasLease = leased.has(roomKey(room.apartmentCode, room.roomNo));
        return room.status === '已租'
          ? !hasLease
          : hasLease && room.status !== '空置';
      })
      .map((room) => ({
        sheet: 'rooms',
        rowNumber: room.rowNumber,
        field: 'status',
        message: '已租房间与本批在住租约须按公寓编号和房间号对应',
      }));
  }

  /** 同一事务内先公寓后租约落地；任一行失败由调用方整批回滚 */
  async execute(
    manager: EntityManager,
    rows: MigrationBatchRows,
    batchId: string,
    batchName: string,
    operatorId: string,
  ): Promise<{
    outcomes: MigrationBatchResult;
    warnings: ImportRowWarning[];
  }> {
    const apartmentResult = await this.apartmentImporter.execute(
      manager,
      rows.apartments,
      batchId,
      batchName,
      operatorId,
    );
    const apartmentsByCode = await this.apartmentMapByCode(
      manager,
      rows.apartments,
      apartmentResult.outcomes,
    );
    await this.operationImporter.execute(
      manager,
      rows.rooms ?? [],
      [],
      batchId,
      operatorId,
    );
    const leaseResult = await this.historyImporter.execute(
      manager,
      rows.leases,
      batchId,
      batchName,
      operatorId,
      async (m, row) => {
        const apartment = row.apartmentCode
          ? apartmentsByCode.get(normalizeApartmentCode(row.apartmentCode))
          : undefined;
        if (apartment) return { apartment, operatingAssumed: true };
        const found = row.apartmentCode
          ? await this.findApartmentByCode(m, row.apartmentCode)
          : null;
        return found ? { apartment: found, operatingAssumed: false } : null;
      },
    );
    await this.operationImporter.execute(
      manager,
      [],
      rows.openingBills ?? [],
      batchId,
      operatorId,
    );
    return {
      outcomes: {
        apartments: apartmentResult.outcomes,
        leases: leaseResult.outcomes,
      },
      warnings: [...apartmentResult.warnings, ...leaseResult.warnings],
    };
  }

  /**
   * 租约行的公寓解析（check 阶段）：编号优先匹配同文件公寓台账行
   * （DB 已存在该公寓时用真实档案做房间/区间校验；未落库时返回占位档案
   * 并标记 inFilePending——占位 ID 非 uuid，不得触碰房间等数据库校验；
   * 两者都跳过「须可经营」前置——同事务内公寓先行启用）；未命中再查 DB 编号。
   */
  private async resolveLeaseApartment(
    manager: EntityManager,
    apartmentRows: ApartmentImportRow[],
    row: ImportBatchRow,
  ): Promise<LeaseApartmentResolution | null> {
    const code = row.apartmentCode?.trim();
    if (!code) return null;
    const inFileRow = apartmentRows.find(
      (item) =>
        item.apartmentCode &&
        normalizeApartmentCode(item.apartmentCode) ===
          normalizeApartmentCode(code),
    );
    if (inFileRow) {
      const existing =
        (await this.findApartmentByCode(manager, code)) ??
        (inFileRow.apartmentName
          ? await this.findApartmentByName(manager, inFileRow.apartmentName)
          : null);
      if (existing) return { apartment: existing, operatingAssumed: true };
      return {
        apartment: {
          id: `migration:${normalizeApartmentCode(code)}`,
          name: inFileRow.apartmentName ?? code,
          status: ApartmentStatus.OPERATING,
        } as Apartment,
        operatingAssumed: true,
        inFilePending: true,
      };
    }
    const found = await this.findApartmentByCode(manager, code);
    return found ? { apartment: found, operatingAssumed: false } : null;
  }

  /** 公寓落地结果按编号建映射：租约行凭同文件编号直接命中本批落成的公寓 */
  private async apartmentMapByCode(
    manager: EntityManager,
    apartmentRows: ApartmentImportRow[],
    outcomes: Array<{ rowNumber: number; apartmentId: string }>,
  ): Promise<Map<string, Apartment>> {
    const byId = new Map(
      outcomes.map((outcome) => [outcome.rowNumber, outcome]),
    );
    const apartments = await manager.getRepository(Apartment).findBy({
      id: In([...byId.values()].map((outcome) => outcome.apartmentId)),
    });
    const byApartmentId = new Map(
      apartments.map((apartment) => [apartment.id, apartment]),
    );
    const map = new Map<string, Apartment>();
    for (const row of apartmentRows) {
      if (!row.apartmentCode) continue;
      const outcome = byId.get(row.rowNumber);
      const apartment = outcome && byApartmentId.get(outcome.apartmentId);
      if (apartment)
        map.set(normalizeApartmentCode(row.apartmentCode), apartment);
    }
    return map;
  }

  /** 编号不区分大小写命中（apartments.code 部分唯一索引的查询口径） */
  private findApartmentByCode(manager: EntityManager, code: string) {
    return manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.code) = LOWER(:code)', { code })
      .getOne();
  }

  private findApartmentByName(manager: EntityManager, name: string) {
    return manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.name) = LOWER(:name)', { name })
      .getOne();
  }
}
