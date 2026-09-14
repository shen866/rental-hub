import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import { Bill, BillStatus, BillSource } from '../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../bills/entities/bill-item.entity';
import { Payment } from '../bills/entities/payment.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { Room } from '../apartments/entities/room.entity';
import { Tenant } from '../tenants/entities/tenant.entity';
import { Deposit } from '../leases/entities/deposit.entity';
import { ImportRecord } from './entities/import-record.entity';
import { ImportLink } from './entities/import-link.entity';
import { ImportRevision } from './entities/import-revision.entity';
import {
  ImportBillCorrectionDto,
  ImportCorrectionDto,
  ImportRevokeDto,
} from './dto/import-correction.dto';
import { addMoney } from '../../common/utils/money.util';
import { businessToday } from '../../common/utils/date.util';
import {
  dateKeyOf,
  normalizeHistoryDate,
} from './validators/history-row.validator';

@Injectable()
export class ImportCorrectionsService {
  constructor(private readonly dataSource: DataSource) {}

  /** 纠错与发布共用租约行锁；版本冲突不覆盖他人的新确认。 */
  private async load(manager: EntityManager, id: string, version?: number) {
    const lease = await manager
      .getRepository(Lease)
      .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!lease?.importHandover) throw new NotFoundException('导入租约不存在');
    if (lease.importHandover.managementStatus !== 'STAGED')
      throw new BadRequestException('已发布租约不能在导入模块纠错或撤销');
    if (
      version !== undefined &&
      (lease.importHandover.revision ?? 0) !== version
    )
      throw new ConflictException('资料已变化，请刷新后重新确认');
    return lease;
  }

  /** 租约及原始账单快照同时保留，不通过删除来源记录抹除错误事实。 */
  private async snapshot(manager: EntityManager, lease: Lease) {
    const bills = await manager
      .getRepository(Bill)
      .find({ where: { leaseId: lease.id }, relations: { items: true } });
    return { lease: structuredClone(lease), bills };
  }

  /** 校验并替换历史条目；拆分守恒，金额纠错重新进入期初核实。 */
  private async correctBill(
    manager: EntityManager,
    lease: Lease,
    input: ImportBillCorrectionDto,
  ) {
    const bill = await manager.getRepository(Bill).findOne({
      where: { id: input.billId, leaseId: lease.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !bill ||
      bill.source !== BillSource.HISTORY ||
      bill.status === BillStatus.VOID ||
      bill.status === BillStatus.WRITTEN_OFF ||
      (await manager.getRepository(Payment).existsBy({ billId: bill.id }))
    )
      throw new BadRequestException('账单不存在或已有经营收款，不能修改');
    const total = addMoney(...input.items.map((item) => item.amount));
    if (input.mode === 'SPLIT' && total !== bill.totalAmount)
      throw new BadRequestException('拆分前后账单总额必须相等');
    if (
      input.items.some(
        (item) =>
          item.category === BillCategory.DEPOSIT ||
          item.name === '历史费用未拆分' ||
          item.periodStart > item.periodEnd,
      )
    )
      throw new BadRequestException(
        '请填写有效费用类别和覆盖期间，押金需在押金分区核实',
      );
    const otherItems = await manager.getRepository(BillItem).find({
      where: {
        bill: {
          leaseId: lease.id,
          status: Not(In([BillStatus.VOID, BillStatus.WRITTEN_OFF])),
        },
      },
    });
    for (const item of input.items) {
      if (
        otherItems.some(
          (other) =>
            other.billId !== bill.id &&
            other.name === item.name &&
            dateKeyOf(other.periodStart) <= item.periodEnd &&
            dateKeyOf(other.periodEnd) >= item.periodStart,
        )
      )
        throw new BadRequestException('调整后的费用期间与其他历史账单重叠');
    }
    await manager.getRepository(BillItem).softDelete({ billId: bill.id });
    await manager.getRepository(BillItem).save(
      input.items.map((item) => ({
        ...item,
        billId: bill.id,
        periodStart: new Date(item.periodStart),
        periodEnd: new Date(item.periodEnd),
      })),
    );
    await manager.getRepository(Bill).update(bill.id, {
      totalAmount: total,
      confirmedAmount: total,
      revision: bill.revision + 1,
      ...(input.mode === 'REPLACE' ? { status: BillStatus.UNVERIFIED } : {}),
    });
  }

  /** 页面纠错：只改明确提交的事实，相关收费边界全部重新核实。 */
  async correct(id: string, input: ImportCorrectionDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(1788800000)');
      const lease = await this.load(manager, id, input.version);
      const before = await this.snapshot(manager, lease);
      if (!input.reason.trim()) throw new BadRequestException('请填写纠错原因');
      if (input.roomId) {
        const room = await manager
          .getRepository(Room)
          .findOneBy({ id: input.roomId });
        if (!room) throw new BadRequestException('目标房间不存在');
        const current = await manager
          .getRepository(Room)
          .findOneByOrFail({ id: lease.roomId });
        if (room.apartmentId !== current.apartmentId)
          throw new BadRequestException('跨公寓关联错误请撤销后重新导入');
        const readings = await manager
          .getRepository(MeterReading)
          .countBy({ leaseId: id });
        if (readings && room.id !== current.id)
          throw new BadRequestException(
            '已有归属原房间的读数，请撤销后重导该租约及读数',
          );
        lease.roomId = room.id;
      }
      if (input.tenantId) {
        if (
          !(await manager
            .getRepository(Tenant)
            .existsBy({ id: input.tenantId }))
        )
          throw new BadRequestException('租客不存在');
        lease.tenantId = input.tenantId;
      }
      if (input.startDate) {
        const startDate = normalizeHistoryDate(input.startDate);
        if (!startDate) throw new BadRequestException('起租日期无效');
        if (startDate > businessToday())
          throw new BadRequestException(
            '起租日期在未来；尚未起租的合同请走正常签约',
          );
        lease.startDate = new Date(`${startDate}T00:00:00Z`);
      }
      if (input.endDate) lease.endDate = new Date(input.endDate);
      if (input.termType) lease.importHandover!.termType = input.termType;
      if (input.occupancy) lease.importHandover!.occupancy = input.occupancy;
      if (input.termType === '不定期') lease.endDate = null;
      if (lease.importHandover!.termType === '固定期限' && !lease.endDate)
        throw new BadRequestException('固定期限必须填写结束日期');
      if (
        lease.endDate &&
        dateKeyOf(lease.endDate) < dateKeyOf(lease.startDate)
      )
        throw new BadRequestException('结束日期不能早于起租日期');
      this.correctTerminated(lease, input);
      if (input.rentAmount !== undefined) lease.rentAmount = input.rentAmount;
      if (input.rentCycle) lease.rentCycle = input.rentCycle;
      for (const bill of input.bills ?? [])
        await this.correctBill(manager, lease, bill);
      lease.importHandover = {
        ...lease.importHandover!,
        revision: input.version + 1,
        rentFrom: null,
        waterReadingId: null,
        powerReadingId: null,
        waterBillingMode: null,
        powerBillingMode: null,
      };
      await manager.getRepository(Lease).save(lease);
      await manager.getRepository(ImportRevision).save({
        leaseId: id,
        version: input.version + 1,
        action: 'CORRECT',
        operatorId,
        reason: input.reason.trim(),
        before,
        after: await this.snapshot(manager, lease),
      });
      return lease;
    });
  }

  /** 退租事实必须与居住情况一致：已退租须有退租日，在住须清除退租事实。 */
  private correctTerminated(lease: Lease, input: ImportCorrectionDto) {
    const handover = lease.importHandover!;
    const occupancy = input.occupancy ?? handover.occupancy;
    if (input.terminatedDate !== undefined) {
      if (occupancy !== '已退租')
        throw new BadRequestException('仅已退租租约可以填写退租日期');
      const terminatedDate = normalizeHistoryDate(input.terminatedDate);
      if (!terminatedDate) throw new BadRequestException('退租日期无效');
      if (terminatedDate < dateKeyOf(lease.startDate))
        throw new BadRequestException('退租日期不能早于起租日期');
      if (terminatedDate > businessToday())
        throw new BadRequestException('退租日期不能是未来日期');
      lease.terminatedAt = new Date(`${terminatedDate}T00:00:00Z`);
      lease.status = LeaseStatus.TERMINATED;
      return;
    }
    if (occupancy === '已退租') {
      if (!lease.terminatedAt)
        throw new BadRequestException('已退租需提供起租日之后的实际退租日期');
      if (dateKeyOf(lease.startDate) > dateKeyOf(lease.terminatedAt))
        throw new BadRequestException('起租日期不能晚于退租日期');
      return;
    }
    if (occupancy === '在住') {
      lease.terminatedAt = null;
      if (lease.status === LeaseStatus.TERMINATED)
        lease.status = LeaseStatus.DRAFT;
    }
  }

  history(leaseId: string) {
    return this.dataSource
      .getRepository(ImportRevision)
      .find({ where: { leaseId }, order: { createdAt: 'DESC' } });
  }

  /** 撤销影响范围由真实关联计算；不删除共享租客、房间或原文件。 */
  private async scope(manager: EntityManager, lease: Lease) {
    const bills = await manager
      .getRepository(Bill)
      .findBy({ leaseId: lease.id });
    const readings = await manager
      .getRepository(MeterReading)
      .findBy({ leaseId: lease.id });
    const ids = [
      lease.id,
      ...bills.map((bill) => bill.id),
      ...readings.map((reading) => reading.id),
    ];
    const records = await manager
      .getRepository(ImportRecord)
      .findBy({ entityId: In(ids), active: true });
    const links = records.length
      ? await manager
          .getRepository(ImportLink)
          .findBy({ recordId: In(records.map((record) => record.id)) })
      : [];
    const blockers: string[] = [];
    if (
      bills.length &&
      (await manager
        .getRepository(Payment)
        .existsBy({ billId: In(bills.map((bill) => bill.id)) }))
    )
      blockers.push('已有经营收款');
    if (readings.length) {
      const shared = await manager
        .getRepository(Lease)
        .createQueryBuilder('lease')
        .where('lease.id != :id', { id: lease.id })
        .andWhere(
          `(lease."importHandover"->>'waterReadingId' IN (:...ids) OR lease."importHandover"->>'powerReadingId' IN (:...ids))`,
          { ids: readings.map((reading) => reading.id) },
        )
        .getCount();
      if (shared) blockers.push('起算读数被其他租约引用');
      const dependent = await manager
        .getRepository(MeterReading)
        .createQueryBuilder('reading')
        .where('reading.meterId IN (:...meters)', {
          meters: [...new Set(readings.map((reading) => reading.meterId))],
        })
        .andWhere('reading.id NOT IN (:...ids)', {
          ids: readings.map((reading) => reading.id),
        })
        .andWhere('reading.readingDate >= :start', {
          start: readings
            .map((reading) => dateKeyOf(reading.readingDate))
            .sort()[0],
        })
        .andWhere('(reading.leaseId IS NULL OR reading.leaseId != :id)', {
          id: lease.id,
        })
        .getCount();
      if (dependent)
        blockers.push('相关表计已有其他归属的后续读数，请先核实其计费依赖');
    }
    const batchIds = [...new Set(links.map((link) => link.batchId))].sort();
    if (batchIds.length > 1)
      blockers.push('其他批次仍引用这些数据，不能撤销共享对象');
    const managedRoomUse = await manager
      .getRepository(Lease)
      .createQueryBuilder('lease')
      .where('lease.roomId = :roomId AND lease.id != :id', {
        roomId: lease.roomId,
        id: lease.id,
      })
      .andWhere(
        `(lease."importHandover" IS NULL OR lease."importHandover"->>'managementStatus' = 'MANAGED')`,
      )
      .getCount();
    if (readings.length && managedRoomUse)
      blockers.push('同房间存在已发布租约，需先核实读数计费依赖');
    const scopeToken = createHash('sha256')
      .update(
        JSON.stringify({
          ids: ids.sort(),
          links: links.map((link) => link.id).sort(),
          version: lease.importHandover!.revision ?? 0,
        }),
      )
      .digest('hex');
    return {
      version: lease.importHandover!.revision ?? 0,
      scopeToken,
      billIds: bills.map((bill) => bill.id),
      readingIds: readings.map((reading) => reading.id),
      batchIds,
      blockers,
      records,
    };
  }

  previewRevoke(id: string) {
    return this.dataSource.transaction(async (manager) =>
      this.scope(manager, await this.load(manager, id)),
    );
  }

  /** 撤销保存全量快照、软删除专属经营实体，并保留失效来源映射以供追溯。 */
  async revoke(id: string, input: ImportRevokeDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(1788800000)');
      const lease = await this.load(manager, id, input.version);
      if (!input.reason.trim()) throw new BadRequestException('请填写撤销原因');
      const scope = await this.scope(manager, lease);
      if (scope.scopeToken !== input.scopeToken)
        throw new ConflictException('撤销范围已变化，请重新预览');
      if (scope.blockers.length)
        throw new BadRequestException(scope.blockers.join('；'));
      const before = await this.snapshot(manager, lease);
      const readings = await manager
        .getRepository(MeterReading)
        .findBy({ leaseId: id });
      await manager.getRepository(ImportRevision).save({
        leaseId: id,
        version: input.version + 1,
        action: 'REVOKE',
        operatorId,
        reason: input.reason,
        before: { ...before, readings },
        after: { revoked: true, batchIds: scope.batchIds },
      });
      if (scope.records.length)
        await manager
          .getRepository(ImportRecord)
          .update(
            { id: In(scope.records.map((record) => record.id)) },
            { active: false },
          );
      await manager.getRepository(Bill).softDelete({ leaseId: id });
      await manager.getRepository(Deposit).softDelete({ leaseId: id });
      await manager.getRepository(MeterReading).softDelete({ leaseId: id });
      await manager.getRepository(Lease).softDelete(id);
      return { success: true };
    });
  }
}
