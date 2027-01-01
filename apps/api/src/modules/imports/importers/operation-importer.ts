import { validOpeningSettlement } from '../validators/exported-bills';
import { locatedLeaseByRef } from '../../leases';
import { activeApartmentContract } from '../../master-leases';
import { requireApartmentByCode } from '../../apartments';
import { openingBillChoices } from '../../../shared/opening-bill-categories';
import { importChoices } from '../sheets/import-choices';
import { normalizeHistoryDate } from '../validators/history-row.validator';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { RoomLifecycleService } from '../../rental-properties';
import { BillingEngineService } from '../../bills';
import { ManualExpensesService } from '../../expenses';
import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import type { ImportRowError } from '../types/history-row.type';
import { MAX_ROOM_COUNT } from '../../../shared/room-layout';
import type {
  OpeningBillImportRow,
  RoomImportRow,
} from '../types/operation-import-row.type';
import {
  ROOM_IMPORT_COLUMNS,
  ROOM_IMPORT_STATUS_HINT,
  ROOM_IMPORT_STATUSES,
} from '../sheets/operation-import-columns';
import { normalizeApartmentCode } from '../workbook/apartment-workbook';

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
    exportedIds: ReadonlySet<string> = new Set(),
  ): ImportRowError[] {
    const errors: ImportRowError[] = [];
    for (const row of rows) {
      if (!row.apartmentCode || !row.roomNo)
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'rooms',
          message: '请填写公寓台账和房间号',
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
      if (
        row.payableSource &&
        (!['MANUAL', 'CONTRACT'].includes(row.payableSource) ||
          row.direction !== '应付')
      )
        errors.push({
          sheet: 'openingBills',
          rowNumber: row.rowNumber,
          field: 'payableSource',
          message: '应付来源仅支持手工、工单或系统迁出的拿房合同租金',
        });
      if (
        row.depositType &&
        (row.depositType !== 'ROOM' ||
          row.direction !== '应收' ||
          row.billType !== '押金')
      )
        errors.push({
          sheet: 'openingBills',
          rowNumber: row.rowNumber,
          field: 'depositType',
          message: '仅租客押金应收可关联房租押金台账',
        });
      if (!importChoices.direction.includes(row.direction ?? ''))
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'openingBills',
          field: 'direction',
          message: '收付方向须为应收或应付',
        });
      if (
        (row.direction === '应收' || row.direction === '应付') &&
        !openingBillChoices[row.direction].includes(row.billType ?? '')
      )
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'openingBills',
          field: 'billType',
          message: `请从${row.direction}费用类型中选择：${openingBillChoices[row.direction].join('、')}`,
        });
      if (
        (row.direction === '应收' && !row.leaseRef && !row.roomNo) ||
        (row.direction === '应付' && !row.apartmentCode)
      )
        errors.push({
          sheet: 'openingBills',
          rowNumber: row.rowNumber,
          field: row.direction === '应收' ? 'roomNo' : 'apartmentName',
          message:
            row.direction === '应收' ? '应收须填房间号' : '应付须填写公寓台账',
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
      if (!validOpeningSettlement(row, exportedIds))
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'openingBills',
          field: 'settledAmount',
          message:
            row.payableSource === 'CONTRACT'
              ? '迁出未清租金须与原拿房合同匹配，已付金额不能超过应付金额'
              : row.sourceTenantId || row.openingOffsetAmount != null
                ? '迁出应收须匹配原租约、房号与租客，抵扣及已结清金额不可超过账单金额'
                : '只能迁入已结清账单，已结清金额须等于账单金额',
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

  /** 先落房间，再落期初账单；调用方保证与公寓、租约处于同一事务。 */
  async execute(
    manager: EntityManager,
    rooms: RoomImportRow[],
    openingBills: OpeningBillImportRow[],
    batchId: string,
    operatorId: string,
    exportedIds: ReadonlySet<string> = new Set(),
  ) {
    const apartmentIds = new Set<string>();
    for (const row of rooms) {
      const apartment = await requireApartmentByCode(
        manager,
        normalizeApartmentCode(row.apartmentCode!),
      );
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
        handoverOn: row.handoverOn
          ? normalizeHistoryDate(row.handoverOn)
          : null,
        vacantSince: row.vacantSince
          ? new Date(`${row.vacantSince}T00:00:00Z`)
          : null,
        importBatchId: batchId,
      });
    }
    for (const apartmentId of apartmentIds)
      await this.roomLifecycle.recalculateCostShares(manager, apartmentId);
    for (const row of openingBills)
      await this.saveOpeningBill(manager, row, operatorId, exportedIds);
    return { rooms: rooms.length, openingBills: openingBills.length };
  }

  private async saveOpeningBill(
    manager: EntityManager,
    row: OpeningBillImportRow,
    operatorId: string,
    exportedIds: ReadonlySet<string>,
  ) {
    const period = new Date(`${normalizeHistoryDate(row.period!)}T00:00:00Z`);
    const dueDate = new Date(`${normalizeHistoryDate(row.dueDate!)}T00:00:00Z`);
    const settledAmount = row.settledAmount;
    if (
      row.amount == null ||
      settledAmount == null ||
      !validOpeningSettlement(row, exportedIds)
    )
      throw new BadRequestException('只能迁入全额结清的账单');
    if (row.direction === '应收') {
      if (!row.leaseRef)
        throw new BadRequestException('历史应收未能关联在住租约，请核对房间号');
      const lease = await locatedLeaseByRef(manager, row.leaseRef);
      if (!lease) throw new BadRequestException(`租约 ${row.leaseRef} 不存在`);
      if (
        !row.apartmentCode ||
        normalizeApartmentCode(
          lease.room.apartment.code ?? lease.room.apartment.id,
        ) !== normalizeApartmentCode(row.apartmentCode)
      )
        throw new BadRequestException('历史应收租约必须属于本文件的公寓');
      await this.billing.createOpeningReceivable(
        {
          leaseId: lease.id,
          depositType:
            row.depositType === 'ROOM' ? DepositType.ROOM : undefined,
          billType: row.billType!,
          name: row.sourceBillName,
          period,
          dueDate,
          amount: row.amount,
          settledAmount,
          openingOffsetAmount: row.openingOffsetAmount,
          operatorId,
        },
        manager,
      );
      return;
    }
    if (!row.apartmentCode)
      throw new BadRequestException('历史应付未能关联公寓，请核对公寓台账');
    const apartment = await requireApartmentByCode(
      manager,
      normalizeApartmentCode(row.apartmentCode),
    );
    const masterLease =
      apartment.currentMasterLeaseId &&
      (await activeApartmentContract(
        manager,
        apartment.currentMasterLeaseId,
        apartment.id,
      ));
    if (!masterLease)
      throw new BadRequestException('历史应付对应拿房合同不存在');
    await this.manualExpenses.createOpeningPayable(
      {
        masterLeaseId: row.payableSource === 'MANUAL' ? null : masterLease.id,
        sourceBillId: row.sourceBillId,
        apartmentId: apartment.id,
        billType: row.billType!,
        name: row.sourceBillName,
        period,
        dueDate,
        amount: row.amount,
        settledAmount,
        operatorId,
      },
      manager,
    );
  }
}
