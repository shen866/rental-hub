import { LeaseContinuationService } from '../../accounting/lease-continuation.module';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';
import { businessToday, dateKeyOf } from '../../../common/utils/date.util';
import { normalizeHistoryDate } from '../validators/history-row.validator';
import {
  NEVER_BILLED,
  exportedBillingMonth,
  firstImportedCycle,
} from '../billing-month';
import { checkSourceBillIds } from '../validators/source-bill.validator';
import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import {
  Apartment,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import type {
  MigrationBatchRows,
  MigrationBatchResult,
} from '../types/migration-batch.type';
import type {
  ImportBatchRow,
  ImportRowError,
  ImportRowWarning,
} from '../types/history-row.type';
import {
  APARTMENTS_SHEET,
  LEASES_SHEET,
  OPENING_BILLS_SHEET,
  ROOMS_SHEET,
} from '../types/migration-sheet.type';
import { Lease } from '../../leases/entities/lease.entity';
import { OperationImporter } from './operation-importer';
import { normalizeApartmentCode } from '../validators/migration-cross-sheet.validator';
import { ApartmentMasterLeaseImporter } from './apartment-master-lease-importer';
import {
  HistoryImporter,
  type LeaseApartmentResolution,
} from './history-importer';
import type { ApartmentImportRow } from '../types/apartment-row.type';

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
    private readonly continuation: LeaseContinuationService,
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
      ...(await this.checkOccupancy(manager, rows)),
      ...this.checkBillPeriods(rows),
      ...(await this.checkExistingPayableContract(manager, rows)),
      ...(await this.checkReceivableApartments(manager, rows)),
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

  /** 逐笔核对合同有效期及周期费截止月，允许只填部分历史明细。 */
  private checkBillPeriods(rows: MigrationBatchRows): ImportRowError[] {
    const leases = new Map(rows.leases.map((row) => [row.roomNo, row]));
    const errors: ImportRowError[] = [];
    const today = businessToday();
    for (const bill of rows.openingBills ?? []) {
      if (bill.direction === '应付' && bill.payableSource === 'MANUAL')
        continue;
      const contract =
        bill.direction === '应收'
          ? leases.get(bill.roomNo)
          : rows.apartments[0];
      const period = bill.period && normalizeHistoryDate(bill.period);
      if (!contract || !period) continue;
      const start =
        contract.startDate && normalizeHistoryDate(contract.startDate);
      const end = contract.endDate && normalizeHistoryDate(contract.endDate);
      const openEnded = bill.direction === '应收' && end && end < today;
      const rentStart =
        bill.direction === '应付'
          ? (rows.apartments[0]?.rentStartDate ?? start)
          : start;
      const month =
        contract.billedThroughMonth ??
        (rentStart
          ? exportedBillingMonth(
              firstImportedCycle(contract, rentStart, today),
              rentStart,
              contract.rentCycle,
            )
          : undefined);
      const periodic = ['租金', '租赁费用', '固定费用', '水电费用'].includes(
        bill.billType ?? '',
      );
      if (
        (start && period.slice(0, 7) < start.slice(0, 7)) ||
        (end && !openEnded && period.slice(0, 7) > end.slice(0, 7))
      )
        errors.push({
          sheet: 'openingBills',
          rowNumber: bill.rowNumber,
          field: 'period',
          message: '账期不在对应合同有效月份内',
        });
      else if (
        periodic &&
        month &&
        (month === NEVER_BILLED || period.slice(0, 7) > month)
      )
        errors.push({
          sheet: 'openingBills',
          rowNumber: bill.rowNumber,
          field: 'period',
          message: '周期费用的账期超出对应合同的已出账至月份',
        });
    }
    return errors;
  }

  /** 旧批次可单独补录应付，使用本公寓实际生效的拿房合同核对日期。 */
  private async checkExistingPayableContract(
    manager: EntityManager,
    rows: MigrationBatchRows,
  ): Promise<ImportRowError[]> {
    if (rows.apartments.length) return [];
    const bills = (rows.openingBills ?? []).filter(
      (row) => row.direction === '应付' && row.apartmentCode,
    );
    if (!bills.length) return [];
    const apartment = await this.findApartmentByCode(
      manager,
      bills[0].apartmentCode!,
    );
    const contract =
      apartment?.currentMasterLeaseId &&
      (await manager.findOneBy(MasterLease, {
        id: apartment.currentMasterLeaseId,
        apartmentId: apartment.id,
        status: MasterLeaseStatus.ACTIVE,
        isTerminating: false,
      }));
    if (!contract)
      return bills.map((row) => ({
        sheet: 'openingBills',
        rowNumber: row.rowNumber,
        field: 'direction',
        message: '本公寓没有可关联的生效拿房合同',
      }));
    const start = dateKeyOf(contract.rentStartDate ?? contract.startDate);
    return this.checkBillPeriods({
      leases: [],
      openingBills: bills,
      apartments: [
        {
          rowNumber: 2,
          startDate: dateKeyOf(contract.startDate),
          endDate: dateKeyOf(contract.endDate),
          rentStartDate: start,
          rentCycle: contract.rentCycle,
          billedThroughMonth: exportedBillingMonth(
            contract.nextBillingDate
              ? dateKeyOf(contract.nextBillingDate)
              : undefined,
            start,
            contract.rentCycle,
          ),
        },
      ],
    });
  }

  /** 历史应收只能引用本批新建租约或当前公寓已有租约。 */
  private async checkReceivableApartments(
    manager: EntityManager,
    rows: MigrationBatchRows,
  ): Promise<ImportRowError[]> {
    const leaseRooms = new Set(rows.leases.map((row) => row.roomNo));
    const missingRooms: ImportRowError[] = (rows.openingBills ?? [])
      .filter(
        (row) =>
          row.direction === '应收' && row.roomNo && !leaseRooms.has(row.roomNo),
      )
      .map((row) => ({
        sheet: 'openingBills',
        rowNumber: row.rowNumber,
        field: 'roomNo',
        message: '此房间号在本文件的租约台账中没有对应的在住租约',
      }));
    const bills = (rows.openingBills ?? []).filter(
      (row) => row.direction === '应收' && !row.roomNo && row.leaseRef,
    );
    if (!bills.length) return missingRooms;
    const leases = await manager.find(Lease, {
      where: { ref: In(bills.map((row) => row.leaseRef!)) },
      relations: { room: { apartment: true } },
    });
    const byRef = new Map(leases.map((lease) => [lease.ref, lease]));
    for (const bill of bills) {
      const lease = byRef.get(bill.leaseRef!);
      if (
        !lease ||
        !bill.apartmentCode ||
        normalizeApartmentCode(
          lease.room.apartment.code ?? lease.room.apartment.id,
        ) !== normalizeApartmentCode(bill.apartmentCode)
      ) {
        missingRooms.push({
          sheet: 'openingBills',
          rowNumber: bill.rowNumber,
          field: 'leaseRef',
          message: '账单关联的租约不属于本公寓',
        });
        continue;
      }
      const start = dateKeyOf(lease.startDate);
      missingRooms.push(
        ...this.checkBillPeriods({
          apartments: [],
          leases: [
            {
              rowNumber: 2,
              roomNo: lease.room.roomNo,
              startDate: start,
              endDate: lease.endDate ? dateKeyOf(lease.endDate) : undefined,
              billedThroughMonth: exportedBillingMonth(
                lease.nextBillingDate
                  ? dateKeyOf(lease.nextBillingDate)
                  : (lease.importHandover?.rentFrom ?? undefined),
                start,
                lease.rentCycle,
              ),
            },
          ],
          openingBills: [{ ...bill, roomNo: lease.room.roomNo }],
        }),
      );
    }
    return missingRooms;
  }

  /** 已租单元必须与在住租约成对迁移，避免导入后占用与合同不一致。 */
  private async checkOccupancy(
    manager: EntityManager,
    rows: MigrationBatchRows,
  ): Promise<ImportRowError[]> {
    const roomKey = (code?: string, roomNo?: string) =>
      JSON.stringify([code?.toLowerCase(), roomNo]);
    const leaseByRoom = new Map(
      rows.leases.map((l) => [roomKey(l.apartmentCode, l.roomNo), l]),
    );
    const rooms = rows.rooms ?? [];
    const errors: ImportRowError[] = [];
    for (const room of rooms) {
      const lease = leaseByRoom.get(roomKey(room.apartmentCode, room.roomNo));
      const state = lease?.handoverState;
      const day = room.handoverOn && normalizeHistoryDate(room.handoverOn);
      const valid =
        room.status === '待入住'
          ? state === '待入住' &&
            !!day &&
            day === normalizeHistoryDate(lease?.startDate ?? '')
          : room.status === '待退房'
            ? (state === '计划退租' && !room.handoverOn) ||
              (state === '换房待交接' && !!day)
            : !room.handoverOn &&
              !state &&
              (room.status === '已租'
                ? !!lease
                : !lease || room.status === '空置');
      if (!valid)
        errors.push({
          sheet: 'rooms',
          rowNumber: room.rowNumber,
          field: 'status',
          message:
            '房态、自动交接日与对应租约须一致；普通退租意向不设自动交接日',
        });
    }
    const handovers = rows.leases.filter((l) => l.handoverState);
    const code = handovers[0]?.apartmentCode;
    let master = rows.apartments[0];
    if (code && !master) {
      const apartment = await this.findApartmentByCode(manager, code);
      const contract =
        apartment?.currentMasterLeaseId &&
        (await manager.findOneBy(MasterLease, {
          id: apartment.currentMasterLeaseId,
          status: MasterLeaseStatus.ACTIVE,
          isTerminating: false,
        }));
      if (contract)
        master = {
          rowNumber: 0,
          startDate: dateKeyOf(contract.startDate),
          endDate: dateKeyOf(contract.endDate),
        };
    }
    for (const lease of handovers) {
      if (
        !rooms.some(
          (r) =>
            roomKey(r.apartmentCode, r.roomNo) ===
            roomKey(lease.apartmentCode, lease.roomNo),
        )
      )
        errors.push({
          sheet: 'leases',
          rowNumber: lease.rowNumber,
          field: 'handoverState',
          message: '交接租约须提供对应房间及其房态',
        });
      if (
        !master ||
        (lease.startDate &&
          ((master.startDate && lease.startDate < master.startDate) ||
            (master.endDate &&
              (lease.endDate ?? lease.startDate) > master.endDate)))
      )
        errors.push({
          sheet: 'leases',
          rowNumber: lease.rowNumber,
          field: 'startDate',
          message: '交接租期超出拿房合同期限',
        });
    }
    return errors;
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
    const roomByRow = new Map(
      rows.leases.map((row) => [row.rowNumber, row.roomNo]),
    );
    const refByRoom = new Map(
      leaseResult.outcomes.map((outcome) => [
        roomByRow.get(outcome.rowNumber),
        outcome.leaseRef,
      ]),
    );
    const openingBills = (rows.openingBills ?? []).map((row) =>
      row.direction === '应收' && row.roomNo
        ? { ...row, leaseRef: refByRoom.get(row.roomNo) }
        : row,
    );
    await this.operationImporter.execute(
      manager,
      [],
      openingBills,
      batchId,
      operatorId,
    );
    for (const outcome of leaseResult.outcomes) {
      if (outcome.action === 'CREATED')
        await this.continuation.continueExpiredLease(manager, outcome.leaseId);
    }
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
