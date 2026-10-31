import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { RoomStatus } from '../../apartments/entities/room.entity';
import { RoomLifecycleService } from '../../apartments';
import { BillingEngineService } from '../../bills';
import { ManualExpensesService } from '../../expenses';
import { Lease } from '../../leases/entities/lease.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import type { ImportRowError } from '../types/history-row.type';
import type {
  OpeningBillImportRow,
  RoomImportRow,
} from '../types/operation-import-row.type';
import { normalizeApartmentCode } from '../validators/migration-cross-sheet.validator';

const ROOM_STATUSES: Record<string, RoomStatus> = {
  待收房: RoomStatus.PENDING_HANDOVER,
  可出租: RoomStatus.VACANT,
  已预定: RoomStatus.RESERVED,
  在租: RoomStatus.OCCUPIED,
  退租整备中: RoomStatus.PREPARING,
  已退出: RoomStatus.EXITED,
};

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
      if (
        !row.apartmentCode ||
        !row.roomNo ||
        !row.layout ||
        !ROOM_STATUSES[row.status ?? '']
      )
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'rooms',
          message: '公寓编号、房间号、户型和有效房态必填',
        });
    }
    for (const row of openingBills) {
      if (!['应收', '应付'].includes(row.direction ?? '') || !row.billType)
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'openingBills',
          message: '收付方向须为应收或应付，费用类型必填',
        });
      if (!row.period || !row.dueDate || !row.amount || row.amount <= 0)
        errors.push({
          rowNumber: row.rowNumber,
          sheet: 'openingBills',
          message: '账期、截止日和大于零的账单金额必填',
        });
      if (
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
      const status = ROOM_STATUSES[row.status!];
      await this.roomLifecycle.saveImportedRoom(manager, {
        apartmentId: apartment.id,
        roomNo: row.roomNo!,
        layout: row.layout!,
        status: status === RoomStatus.OCCUPIED ? RoomStatus.VACANT : status,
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
    const period = new Date(`${row.period}T00:00:00Z`);
    const dueDate = new Date(`${row.dueDate}T00:00:00Z`);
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
    const masterLease = await manager.getRepository(MasterLease).findOne({
      where: { apartmentId: apartment.id },
      order: { startDate: 'DESC' },
    });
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
