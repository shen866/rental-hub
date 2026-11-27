import { normalizeHistoryDate } from '../validators/history-row.validator';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { RoomLifecycleService } from '../../apartments';
import { BillingEngineService } from '../../bills';
import { ManualExpensesService } from '../../expenses';
import { Lease } from '../../leases/entities/lease.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';
import type { ImportRowError } from '../types/history-row.type';
import { MAX_ROOM_COUNT } from '../../../shared/room-layout';
import {
  ROOM_IMPORT_COLUMNS,
  ROOM_IMPORT_STATUS_HINT,
  ROOM_IMPORT_STATUSES,
  type OpeningBillImportRow,
  type RoomImportRow,
} from '../types/operation-import-row.type';
import { normalizeApartmentCode } from '../validators/migration-cross-sheet.validator';

@Injectable()
export class OperationImporter {
  constructor(
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly billing: BillingEngineService,
    private readonly manualExpenses: ManualExpensesService,
  ) {}

  check(
    rows: RoomImportRow[],
    openingBills: OpeningBillImportRow[],
  ): ImportRowError[] {
    const errors: ImportRowError[] = [];
    for (const row of rows) {
      if (!row.apartmentCode || !row.roomNo)
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'rooms',
          message: '公寓编号和房间号必填',
        });
      if (!ROOM_IMPORT_STATUSES.has(row.status ?? ''))
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'rooms',
          field: 'status',
          message: ROOM_IMPORT_STATUS_HINT,
        });
      this.checkRoomCounts(row, errors);
    }
    for (const row of openingBills) {
      if (!['应收', '应付'].includes(row.direction ?? '') || !row.billType)
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'openingBills',
          message: '收付方向须为应收或应付，费用类型必填',
        });
      if (
        (row.direction === '应收' && !row.leaseRef) ||
        (row.direction === '应付' && !row.apartmentCode)
      )
        errors.push({
          sheet: 'openingBills',
          rowNumber: row.rowNumber,
          field: row.direction === '应收' ? 'leaseRef' : 'apartmentCode',
          message:
            row.direction === '应收' ? '应收须填租约编号' : '应付须填公寓编号',
        });
      if (
        !row.period ||
        !normalizeHistoryDate(row.period) ||
        !row.dueDate ||
        !normalizeHistoryDate(row.dueDate) ||
        !Number.isFinite(row.amount) ||
        !row.amount ||
        row.amount <= 0
      )
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'openingBills',
          message: '账期、截止日和大于零的账单金额必填',
        });
      if (
        !Number.isFinite(row.settledAmount ?? 0) ||
        (row.settledAmount ?? 0) < 0 ||
        (row.settledAmount ?? 0) > (row.amount ?? 0)
      )
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'openingBills',
          message: '已核销金额必须在 0 与账单金额之间',
        });
    }
    return errors;
  }

  /** 空白表示未提供资料，已填写的数量必须符合数据库整数范围。 */
  private checkRoomCounts(row: RoomImportRow, errors: ImportRowError[]) {
    for (const { field, header } of ROOM_IMPORT_COLUMNS.filter(
      (column) => column.numeric,
    )) {
      const value = row[field as keyof RoomImportRow];
      if (
        value == null ||
        (typeof value === 'number' &&
          Number.isInteger(value) &&
          value >= 0 &&
          value <= MAX_ROOM_COUNT)
      )
        continue;
      errors.push({
        rowNumber: row.rowNumber,
        sheet: 'rooms',
        field,
        message: `${header}必须是 0 至 ${MAX_ROOM_COUNT} 的整数`,
      });
    }
  }

  /** 先落出租单元，再落期初账单；调用方保证与公寓、租约处于同一事务。 */
  async execute(
    manager: EntityManager,
    rooms: RoomImportRow[],
    openingBills: OpeningBillImportRow[],
    batchId: string,
    operatorId: string,
  ) {
    const apartmentIds = new Set<string>();
    for (const row of rooms) {
      const apartment = await this.apartmentByCode(manager, row.apartmentCode!);
      apartmentIds.add(apartment.id);
      const status = ROOM_IMPORT_STATUSES.get(row.status ?? '');
      if (!status) throw new BadRequestException(ROOM_IMPORT_STATUS_HINT);
      const { bedroomCount, bathroomCount, livingRoomCount } = row;
      await this.roomLifecycle.saveImportedRoom(manager, {
        apartmentId: apartment.id,
        roomNo: row.roomNo!,
        bedroomCount,
        bathroomCount,
        livingRoomCount,
        status,
        vacantSince: row.vacantSince
          ? new Date(`${row.vacantSince}T00:00:00Z`)
          : null,
        importBatchId: batchId,
      });
    }
    for (const apartmentId of apartmentIds)
      await this.roomLifecycle.recalculateCostShares(manager, apartmentId);
    for (const row of openingBills)
      await this.saveOpeningBill(manager, row, operatorId);
    return { rooms: rooms.length, openingBills: openingBills.length };
  }

  private async saveOpeningBill(
    manager: EntityManager,
    row: OpeningBillImportRow,
    operatorId: string,
  ) {
    const period = new Date(`${normalizeHistoryDate(row.period!)}T00:00:00Z`);
    const dueDate = new Date(`${normalizeHistoryDate(row.dueDate!)}T00:00:00Z`);
    const settledAmount = row.settledAmount ?? 0;
    if (row.direction === '应收') {
      if (!row.leaseRef)
        throw new BadRequestException('应收期初账单必须填写租约编号');
      const lease = await manager.getRepository(Lease).findOne({
        where: { ref: row.leaseRef },
      });
      if (!lease) throw new BadRequestException(`租约 ${row.leaseRef} 不存在`);
      await this.billing.createOpeningReceivable(
        {
          leaseId: lease.id,
          billType: row.billType!,
          period,
          dueDate,
          amount: row.amount!,
          settledAmount,
          operatorId,
        },
        manager,
      );
      return;
    }
    if (!row.apartmentCode)
      throw new BadRequestException('应付期初账单必须填写公寓编号');
    const apartment = await this.apartmentByCode(manager, row.apartmentCode);
    const masterLease =
      apartment.currentMasterLeaseId &&
      (await manager.findOneBy(MasterLease, {
        id: apartment.currentMasterLeaseId,
        apartmentId: apartment.id,
        status: MasterLeaseStatus.ACTIVE,
        isTerminating: false,
      }));
    if (!masterLease)
      throw new BadRequestException('期初应付对应拿房合同不存在');
    await this.manualExpenses.createOpeningPayable(
      {
        masterLeaseId: masterLease.id,
        apartmentId: apartment.id,
        billType: row.billType!,
        period,
        dueDate,
        amount: row.amount!,
        settledAmount,
        operatorId,
      },
      manager,
    );
  }

  private apartmentByCode(manager: EntityManager, code: string) {
    return manager
      .getRepository(Apartment)
      .createQueryBuilder('a')
      .where('LOWER(a.code) = LOWER(:code)', {
        code: normalizeApartmentCode(code),
      })
      .getOneOrFail();
  }
}
