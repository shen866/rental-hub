import { businessToday } from '../../common/utils/date.util';
import { randomUUID } from 'node:crypto';
import { ImportBulkResult } from './entities/import-bulk-result.entity';
import { ImportLink } from './entities/import-link.entity';
import {
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  Not,
  In,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate, resolvePagination } from '../../common/utils/paginate';
import {
  OpeningBillItemDto,
  OpeningBillsQueryDto,
  OpeningBillsResultDto,
  OpeningBillVerifyResultDto,
  VerifyOpeningBillsDto,
  VerifyOpeningBillsItemDto,
} from './dto/import-opening-bills.dto';
import { ImportBillsQueryDto } from './dto/import-bills-query.dto';
import { ApartmentStatus } from '../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { Tenant } from '../tenants/entities/tenant.entity';
import {
  Lease,
  LeaseStatus,
  CYCLE_MONTHS,
} from '../leases/entities/lease.entity';
import { Bill, BillStatus, BillSource } from '../bills/entities/bill.entity';
import { BillItem, BillCategory } from '../bills/entities/bill-item.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { MeterType } from '../apartments/entities/meter.entity';
import { Payment } from '../bills/entities/payment.entity';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../leases/entities/deposit.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../leases/entities/deposit-transaction.entity';
import { FeeType, LeaseFee } from '../leases/entities/lease-fee.entity';
import {
  ImportHandoverDto,
  VerifyOpeningBillDto,
} from './dto/import-handover.dto';
import { getPublishBlockers } from './publish-readiness';
import { ImportHandoverItemDto } from './dto/import-handover-item.dto';
import { ImportBulkDto, ImportBulkItemDto } from './dto/import-bulk.dto';
import { ImportBatch } from './entities/import-batch.entity';
import {
  normalizeHistoryDate,
  dateKeyOf,
} from './validators/history-row.validator';

const openingDepositStatus = (
  amount: number,
  paid: number,
  refunded: number,
  deducted: number,
) => {
  const disposed = Math.round((refunded + deducted) * 100);
  const paidCents = Math.round(paid * 100);
  if (paidCents === 0) return DepositStatus.UNPAID;
  if (disposed >= paidCents && deducted > 0) return DepositStatus.DEDUCTED;
  if (disposed >= paidCents) return DepositStatus.REFUNDED;
  if (paid < amount) return DepositStatus.PARTIAL;
  return DepositStatus.PAID;
};

@Injectable()
export class ImportHandoverService {
  constructor(private readonly dataSource: DataSource) {}

  /** 迁入列表包含历史来源、已确认边界与欠缺项，并汇总各租约待核实的期初账单；归档后可继续办理。 */
  async list(batchId?: string): Promise<ImportHandoverItemDto[]> {
    const allLeases = await this.dataSource
      .getRepository(Lease)
      .createQueryBuilder('lease')
      .leftJoinAndSelect('lease.room', 'room')
      .leftJoinAndSelect('room.apartment', 'apartment')
      .leftJoinAndSelect('lease.tenant', 'tenant')
      .leftJoinAndSelect('lease.fees', 'fees')
      .where('lease."importHandover" IS NOT NULL')
      .orderBy('lease.createdAt', 'DESC')
      .getMany();
    const leases = batchId
      ? await this.taskLeases(allLeases, batchId)
      : allLeases;
    const rows = leases.length
      ? await this.dataSource
          .getRepository(Bill)
          .createQueryBuilder('bill')
          .select('bill.leaseId', 'leaseId')
          .addSelect('COUNT(bill.id)', 'count')
          .addSelect('SUM(bill.totalAmount - bill.paidAmount)', 'amount')
          .where('bill.leaseId IN (:...leaseIds)', {
            leaseIds: leases.map((lease) => lease.id),
          })
          .andWhere('bill.source = :source', { source: BillSource.HISTORY })
          .andWhere('bill.status = :status', { status: BillStatus.UNVERIFIED })
          .groupBy('bill.leaseId')
          .getRawMany<{ leaseId: string; count: string; amount: string }>()
      : [];
    const totals = new Map(rows.map((row) => [row.leaseId, row]));
    const readingIds = leases
      .flatMap((lease) => [
        lease.importHandover?.waterReadingId,
        lease.importHandover?.powerReadingId,
      ])
      .filter((id): id is string => !!id);
    const readings = readingIds.length
      ? await this.dataSource
          .getRepository(MeterReading)
          .findBy({ id: In(readingIds) })
      : [];
    const baselines = new Map(
      readings.map((reading) => [
        reading.id,
        `${dateKeyOf(reading.readingDate)} · 读数 ${reading.value}`,
      ]),
    );
    const today = businessToday();
    return leases.map((lease) => {
      const row = totals.get(lease.id);
      const blockers = getPublishBlockers(lease, Number(row?.count ?? 0));
      return {
        summary: this.handoverSummary(lease, baselines),
        blockers,
        canPublish:
          lease.importHandover?.managementStatus !== 'MANAGED' &&
          blockers.length === 0,
        lease: {
          ...lease,
          hasExpired:
            lease.status === LeaseStatus.ACTIVE &&
            lease.endDate !== null &&
            dateKeyOf(lease.endDate) < today,
        },
        unverifiedBillCount: Number(row?.count ?? 0),
        unverifiedAmount: Math.round(Number(row?.amount ?? 0) * 100) / 100,
      };
    });
  }

  /** 将明确确认的收费范围汇总为可核对的业务文字，不展示内部记录 ID。 */
  private handoverSummary(lease: Lease, baselines: Map<string, string>) {
    const state = lease.importHandover!;
    if (state.occupancy === '已退租')
      return ['已退租，启用后归档，不产生后续收费'];
    const summary = [`首个新租金账期：${state.rentFrom ?? '待确认'}`];
    for (const [prefix, label] of [
      ['water', '水'],
      ['power', '电'],
    ] as const) {
      const mode = state[`${prefix}BillingMode`];
      const fixed = lease.fees?.find(
        (fee) => fee.name === `${label}费（固定）`,
      );
      summary.push(
        `${label}费：${mode === 'INCLUDED' ? '包含在租金内' : mode === 'FIXED' ? `每期 ${fixed?.amount ?? '待核实'} 元` : mode === 'METERED' ? `${lease[`${prefix}UnitPrice`]} 元/单位，基准 ${baselines.get(state[`${prefix}ReadingId`] ?? '') ?? '待核实'}` : '待确认'}`,
      );
    }
    return summary;
  }

  /** 按持久化来源关联恢复任务范围，包含重复导入复用的租约。 */
  private async taskLeases(leases: Lease[], batchId: string) {
    const batch = await this.dataSource
      .getRepository(ImportBatch)
      .findOneBy({ id: batchId });
    if (!batch) throw new NotFoundException('导入任务不存在');
    const links = await this.dataSource
      .getRepository(ImportLink)
      .findBy({ batchId });
    const ids = new Set(links.map((link) => link.leaseId).filter(Boolean));
    return leases.filter((lease) => ids.has(lease.id));
  }

  /** 每项只能首次确认，避免已出账后移动边界造成漏收或重收；期限先于租金核实。 */
  async confirm(
    leaseId: string,
    input: ImportHandoverDto,
    operatorId: string,
    fillMissing = false,
    transactionManager?: EntityManager,
  ) {
    if (!input.confirmed)
      throw new BadRequestException('请确认旧账覆盖范围与未结算用量归属');
    const apply = async (manager: EntityManager) => {
      const lease = await manager.getRepository(Lease).findOne({
        where: { id: leaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease?.importHandover) throw new NotFoundException('导入租约不存在');
      if (lease.importHandover.managementStatus === 'MANAGED')
        throw new BadRequestException(
          '该租约已进入正常经营，请在租约管理中办理',
        );
      lease.importHandover.revision = (lease.importHandover.revision ?? 0) + 1;
      if (fillMissing) input = this.onlyMissingMeterValues(lease, input);
      this.confirmOccupancy(lease, input);
      for (const bill of [...(input.openingBills ?? [])].sort((a, b) =>
        a.billId.localeCompare(b.billId),
      )) {
        await this.verifyBillInTransaction(manager, bill.billId, bill, leaseId);
      }
      if (lease.importHandover.occupancy === '已退租')
        return manager.getRepository(Lease).save(lease);
      if (lease.importHandover.occupancy !== '在住')
        throw new BadRequestException('仅在住租约可启用收费接续');
      const withRoom = await manager.getRepository(Lease).findOneOrFail({
        where: { id: leaseId },
        relations: { room: { apartment: true } },
      });
      if (withRoom.room.apartment.status !== ApartmentStatus.DELIVERED)
        throw new BadRequestException(
          '公寓尚未交付或已停止经营，请先处理公寓经营状态',
        );
      this.confirmTermType(lease, input);
      await this.confirmRent(manager, lease, input);
      await this.confirmMeter(manager, lease, input, 'water');
      await this.confirmMeter(manager, lease, input, 'power');
      await this.confirmDeposit(
        manager,
        lease,
        input,
        operatorId,
        'deposit',
        DepositType.ROOM,
      );
      await this.confirmDeposit(
        manager,
        lease,
        input,
        operatorId,
        'keyDeposit',
        DepositType.KEY,
      );
      return manager.getRepository(Lease).save(lease);
    };
    return transactionManager
      ? apply(transactionManager)
      : this.dataSource.transaction(apply);
  }

  /** 批量共用水电规则仅补充缺失项，重复请求不覆盖已经确认的事实。 */
  private onlyMissingMeterValues(
    lease: Lease,
    input: ImportHandoverDto,
  ): ImportHandoverDto {
    const values: ImportHandoverDto = { confirmed: input.confirmed };
    for (const prefix of ['water', 'power'] as const) {
      if (lease.importHandover?.[`${prefix}BillingMode`]) continue;
      values[`${prefix}BillingMode`] = input[`${prefix}BillingMode`];
      values[`${prefix}UnitPrice`] = input[`${prefix}UnitPrice`];
      values[`${prefix}FixedAmount`] = input[`${prefix}FixedAmount`];
    }
    return values;
  }

  /** 每份租约使用独立事务，保留成功结果并逐项返回可重试的业务错误。 */
  async bulk(
    input: ImportBulkDto,
    operatorId: string,
    publish: boolean,
  ): Promise<ImportBulkItemDto[]> {
    if (!publish && (!input.values || !input.values.confirmed))
      throw new BadRequestException('请确认要应用的水电规则');
    if (
      !publish &&
      [input.values?.waterBillingMode, input.values?.powerBillingMode].includes(
        'METERED',
      )
    )
      throw new BadRequestException(
        '按表计费请逐房核实起算读数，不能共用同一个读数',
      );
    const runId = randomUUID();
    const repo = this.dataSource.getRepository(ImportBulkResult);
    const results: ImportBulkItemDto[] = [];
    for (const leaseId of input.leaseIds) {
      const outcome = await repo.save({
        runId,
        leaseId,
        operatorId,
        action: publish ? 'PUBLISH' : 'HANDOVER',
        status: 'PENDING',
        error: null,
      });
      try {
        await this.dataSource.transaction(async (manager) => {
          if (publish) await this.publish(leaseId, manager);
          else
            await this.confirm(
              leaseId,
              input.values!,
              operatorId,
              true,
              manager,
            );
          await manager
            .getRepository(ImportBulkResult)
            .update(outcome.id, { status: 'SUCCESS' });
        });
        results.push({ leaseId, success: true, runId });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : '系统错误，请刷新后重试该租约';
        await repo.update(outcome.id, { status: 'FAILED', error: message });
        results.push({ leaseId, success: false, error: message, runId });
      }
    }
    return results;
  }

  bulkResults(runId?: string) {
    return this.dataSource.getRepository(ImportBulkResult).find({
      where: runId ? { runId } : {},
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  /** 跨租约列出待核实的历史账单：汇总按筛选后的全量统计，不受分页影响。 */
  async openingBills(
    query: OpeningBillsQueryDto,
  ): Promise<OpeningBillsResultDto> {
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    const [bills, total] = await this.filterOpeningBills(
      this.dataSource
        .getRepository(Bill)
        .createQueryBuilder('bill')
        .innerJoinAndSelect('bill.lease', 'lease')
        .innerJoinAndSelect('lease.room', 'room')
        .innerJoinAndSelect('room.apartment', 'apartment')
        .leftJoinAndSelect('lease.tenant', 'tenant')
        .leftJoinAndSelect('bill.items', 'item'),
      query,
    )
      .orderBy('apartment.name', 'ASC')
      .addOrderBy('room.roomNo', 'ASC')
      .addOrderBy('bill.billingDate', 'ASC')
      .addOrderBy('bill.id', 'ASC')
      .skip(skip)
      .take(take)
      .getManyAndCount();
    const totals = await this.filterOpeningBills(
      this.dataSource
        .getRepository(Bill)
        .createQueryBuilder('bill')
        .innerJoin('bill.lease', 'lease')
        .innerJoin('lease.room', 'room')
        .innerJoin('room.apartment', 'apartment')
        .leftJoin('lease.tenant', 'tenant')
        .select('COUNT(bill.id)', 'billCount')
        .addSelect('COALESCE(SUM(bill.totalAmount), 0)', 'amountTotal')
        .addSelect('COUNT(DISTINCT bill.leaseId)', 'leaseCount'),
      query,
    ).getRawOne<{
      billCount: string;
      amountTotal: string;
      leaseCount: string;
    }>();
    return {
      items: bills.map((bill) => this.openingBillItem(bill)),
      total,
      summary: {
        billCount: Number(totals?.billCount ?? 0),
        amountTotal: Math.round(Number(totals?.amountTotal ?? 0) * 100) / 100,
        leaseCount: Number(totals?.leaseCount ?? 0),
      },
    };
  }

  /** 待核实账单的筛选条件由列表与汇总共用，避免两处口径分叉。 */
  private filterOpeningBills(
    builder: SelectQueryBuilder<Bill>,
    query: OpeningBillsQueryDto,
  ): SelectQueryBuilder<Bill> {
    builder
      .where('bill.source = :source', { source: BillSource.HISTORY })
      .andWhere('bill.status = :status', { status: BillStatus.UNVERIFIED });
    if (query.batchId)
      builder.andWhere('bill."importBatchId" = :batchId', {
        batchId: query.batchId,
      });
    if (query.leaseId)
      builder.andWhere('bill."leaseId" = :leaseId', { leaseId: query.leaseId });
    if (query.sourceName)
      builder.andWhere(
        `lease."importHandover" ->> 'sourceName' = :sourceName`,
        { sourceName: query.sourceName },
      );
    if (query.keyword)
      builder.andWhere(
        `(room."roomNo" ILIKE :keyword OR tenant.name ILIKE :keyword OR bill."historicalRef" ILIKE :keyword)`,
        { keyword: `%${query.keyword}%` },
      );
    return builder;
  }

  /** 账单的费用期间取全部明细项的并集，未拆分的历史费用只有一项。 */
  private openingBillItem(bill: Bill): OpeningBillItemDto {
    const items = bill.items ?? [];
    const starts = items.map((item) => dateKeyOf(item.periodStart)).sort();
    const ends = items.map((item) => dateKeyOf(item.periodEnd)).sort();
    const lease = bill.lease;
    return {
      billId: bill.id,
      billRef: bill.historicalRef ?? null,
      leaseId: bill.leaseId,
      leaseRef: lease?.importHandover?.leaseRef ?? null,
      apartmentName: lease?.room?.apartment?.name ?? '',
      roomNo: lease?.room?.roomNo ?? '',
      tenantName: lease?.tenant?.name ?? null,
      managementStatus: lease?.importHandover?.managementStatus ?? '',
      periodStart: starts[0] ?? null,
      periodEnd: ends[ends.length - 1] ?? null,
      dueDate: bill.dueDate ? dateKeyOf(bill.dueDate) : null,
      totalAmount: bill.totalAmount,
      reductionAmount: bill.openingReductionAmount,
      openingPaidAmount: bill.openingPaidAmount,
    };
  }

  /** 逐账单独立事务核实；单条失败不影响其它条，逐项结果按 runId 落库可回查。 */
  async verifyOpeningBills(
    input: VerifyOpeningBillsDto,
    operatorId: string,
  ): Promise<OpeningBillVerifyResultDto[]> {
    const runId = randomUUID();
    const repo = this.dataSource.getRepository(ImportBulkResult);
    const results: OpeningBillVerifyResultDto[] = [];
    for (const item of input.items)
      results.push(await this.verifyOpeningBill(item, operatorId, runId, repo));
    return results;
  }

  /** 先登记待完成结果再核实，进程中断后仍能查到未完成项；未提交的账单不补零。 */
  private async verifyOpeningBill(
    item: VerifyOpeningBillsItemDto,
    operatorId: string,
    runId: string,
    repo: Repository<ImportBulkResult>,
  ): Promise<OpeningBillVerifyResultDto> {
    const bill = await this.dataSource
      .getRepository(Bill)
      .findOneBy({ id: item.billId });
    if (!bill)
      return {
        billId: item.billId,
        success: false,
        error: '历史账单不存在',
        runId,
      };
    const outcome = await repo.save({
      runId,
      billId: bill.id,
      leaseId: bill.leaseId,
      operatorId,
      action: 'VERIFY_OPENING',
      status: 'PENDING',
      error: null,
    });
    try {
      await this.dataSource.transaction(async (manager) => {
        const lease = await manager.getRepository(Lease).findOne({
          where: { id: bill.leaseId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!lease?.importHandover)
          throw new BadRequestException('仅导入租约可核实期初已收');
        await this.verifyBillInTransaction(manager, bill.id, item, lease.id);
        lease.importHandover.revision =
          (lease.importHandover.revision ?? 0) + 1;
        await manager.getRepository(Lease).save(lease);
        await manager
          .getRepository(ImportBulkResult)
          .update(outcome.id, { status: 'SUCCESS' });
      });
      return { billId: bill.id, success: true, runId };
    } catch (error) {
      const message =
        error instanceof HttpException
          ? error.message
          : '系统错误，请重试该账单';
      await repo.update(outcome.id, { status: 'FAILED', error: message });
      return { billId: bill.id, success: false, error: message, runId };
    }
  }

  /** 待核实的居住情况必须由用户明确落定，不能从合同结束日推断。 */
  private confirmOccupancy(lease: Lease, input: ImportHandoverDto) {
    if (!input.occupancy) return;
    const handover = lease.importHandover!;
    if (handover.occupancy !== '待核实')
      throw new BadRequestException('居住情况已确认，不能重复修改');
    if (input.occupancy === '已退租') {
      const terminatedDate = input.terminatedDate
        ? normalizeHistoryDate(input.terminatedDate)
        : null;
      if (!terminatedDate || terminatedDate < dateKeyOf(lease.startDate))
        throw new BadRequestException('已退租需提供起租日之后的实际退租日期');
      if (terminatedDate > businessToday())
        throw new BadRequestException('退租日期不能是未来日期');
      lease.terminatedAt = new Date(`${terminatedDate}T00:00:00Z`);
      lease.status = LeaseStatus.TERMINATED;
    } else {
      lease.terminatedAt = null;
      lease.status = LeaseStatus.DRAFT;
    }
    handover.occupancy = input.occupancy;
  }

  /** 合同期限只能在「待核实」时落定；固定期限必须有晚于起租日的结束日。 */
  private confirmTermType(lease: Lease, input: ImportHandoverDto) {
    if (!input.termType) return;
    const handover = lease.importHandover!;
    if (handover.termType !== '待核实')
      throw new BadRequestException('合同期限已确认，不能重复修改');
    if (input.termType === '固定期限') {
      const endDate = input.endDate
        ? normalizeHistoryDate(input.endDate)
        : null;
      if (!endDate || endDate <= dateKeyOf(lease.startDate))
        throw new BadRequestException('固定期限需提供晚于起租日期的结束日期');
      lease.endDate = new Date(`${endDate}T00:00:00Z`);
    } else lease.endDate = null;
    handover.termType = input.termType;
  }

  /** 租金起点必须与付款周期对齐，同时检查所有旧账费用期间。 */
  private async confirmRent(
    manager: EntityManager,
    lease: Lease,
    input: ImportHandoverDto,
  ) {
    if (!input.rentFrom) return;
    const handover = lease.importHandover!;
    if (handover.rentFrom)
      throw new BadRequestException('租金接续点已确认，不能再次修改起算范围');
    const rentFrom = normalizeHistoryDate(input.rentFrom);
    if (!rentFrom || rentFrom < dateKeyOf(lease.startDate))
      throw new BadRequestException('首个租金账期不能早于起租日期');
    if (handover.termType === '待核实')
      throw new BadRequestException('合同期限待核实，请先核实期限后再启用收费');
    if (
      (!handover.rentKnown && input.rentAmount === undefined) ||
      (!handover.cycleKnown && !input.rentCycle)
    )
      throw new BadRequestException('请补齐每期租金与付款周期');
    if (input.rentAmount !== undefined) lease.rentAmount = input.rentAmount;
    if (input.rentCycle) lease.rentCycle = input.rentCycle;
    const start = new Date(`${dateKeyOf(lease.startDate)}T00:00:00Z`);
    const target = new Date(`${rentFrom}T00:00:00Z`);
    const months =
      (target.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      target.getUTCMonth() -
      start.getUTCMonth();
    const lastDay = new Date(
      Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
    ).getUTCDate();
    if (
      months % CYCLE_MONTHS[lease.rentCycle] ||
      target.getUTCDate() !== Math.min(start.getUTCDate(), lastDay)
    )
      throw new BadRequestException(
        '首个租金账期需与起租日及付款周期对齐；跨期旧账请先核对',
      );
    const items = await manager.getRepository(BillItem).find({
      where: { bill: { leaseId: lease.id, status: Not(BillStatus.VOID) } },
    });
    if (
      items.some(
        (item) =>
          [BillCategory.RENT, BillCategory.FEE].includes(item.category) &&
          dateKeyOf(item.periodEnd) >= rentFrom,
      )
    )
      throw new BadRequestException(
        '租金或固定费已被旧账覆盖，不能重复接续该期间',
      );
    if (items.some((item) => item.name === '历史费用未拆分'))
      throw new BadRequestException(
        '存在未拆分历史费用，请先核对并拆分费用期间，避免重复收费',
      );
    handover.rentFrom = rentFrom;
    handover.rentKnown = true;
    handover.cycleKnown = true;
    // 合同已到期仍在住：明确保留原合同，按到期占用状态经营，不自动续租。
    if (
      lease.importHandover?.managementStatus === 'MANAGED' &&
      lease.endDate &&
      dateKeyOf(lease.endDate) < rentFrom
    )
      lease.status = LeaseStatus.EXPIRED;
  }

  /**
   * 完成迁入确认并启用经营。启用前数据只在导入模块可见；在住租约启用时才真正占用房间。
   */
  async publish(leaseId: string, transactionManager?: EntityManager) {
    const apply = async (manager: EntityManager) => {
      const lease = await manager.getRepository(Lease).findOne({
        where: { id: leaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease?.importHandover) throw new NotFoundException('导入租约不存在');
      const handover = lease.importHandover;
      if (handover.managementStatus === 'MANAGED') return lease;
      const unverifiedBills = await manager.getRepository(Bill).countBy({
        leaseId,
        source: BillSource.HISTORY,
        status: BillStatus.UNVERIFIED,
      });
      const tenant = await manager
        .getRepository(Tenant)
        .findOneBy({ id: lease.tenantId });
      const room = await manager.getRepository(Room).findOne({
        where: { id: lease.roomId },
        relations: { apartment: true },
        lock: { mode: 'pessimistic_write', tables: ['rooms'] },
      });
      const blockers = getPublishBlockers(
        { ...lease, tenant, room },
        unverifiedBills,
      );
      if (blockers.length) throw new BadRequestException(blockers.join('；'));
      if (handover.occupancy === '在住') {
        const today = businessToday();
        lease.status =
          lease.endDate && dateKeyOf(lease.endDate) < today
            ? LeaseStatus.EXPIRED
            : LeaseStatus.ACTIVE;
        await manager.getRepository(Room).update(room!.id, {
          status: RoomStatus.OCCUPIED,
        });
      } else {
        lease.status = LeaseStatus.TERMINATED;
      }

      handover.revision = (handover.revision ?? 0) + 1;
      handover.managementStatus = 'MANAGED';
      handover.managedAt = new Date().toISOString();
      const managedAt = new Date(handover.managedAt);
      await manager
        .getRepository(Room)
        .update({ id: lease.roomId }, { managedAt });
      await manager
        .getRepository(Tenant)
        .update({ id: lease.tenantId }, { managedAt });
      return manager.getRepository(Lease).save(lease);
    };
    return transactionManager
      ? apply(transactionManager)
      : this.dataSource.transaction(apply);
  }

  /** 导入模块专用账单读取（分页），不经过经营域列表过滤。 */
  bills(
    leaseId: string,
    query: ImportBillsQueryDto,
  ): Promise<PaginatedResult<Bill>> {
    return paginate(
      this.dataSource.getRepository(Bill),
      {
        where: { leaseId, source: BillSource.HISTORY },
        relations: { items: true, payments: true },
        order: { billingDate: 'ASC' },
      },
      query.page,
      query.pageSize,
    );
  }

  /** 起算点由用户明确选定，必须属于当前房间且不得遗漏此前未结算用量。 */
  private async confirmMeter(
    manager: EntityManager,
    lease: Lease,
    input: ImportHandoverDto,
    kind: 'water' | 'power',
  ) {
    const id = input[`${kind}ReadingId`];
    const requestedMode = input[`${kind}BillingMode`];
    if (!id && !requestedMode) return;
    const handover = lease.importHandover!;
    if (handover[`${kind}BillingMode`])
      throw new BadRequestException('该项水电收费方式已确认，不能重复修改');
    const mode = requestedMode ?? 'METERED';
    if (mode === 'INCLUDED') {
      handover[`${kind}BillingMode`] = mode;
      return;
    }
    if (mode === 'FIXED') {
      const amount = input[`${kind}FixedAmount`];
      if (amount === undefined)
        throw new BadRequestException('固定水电费需填写每个租金账期的金额');
      await manager.getRepository(LeaseFee).save({
        leaseId: lease.id,
        type: FeeType.OTHER,
        name: kind === 'water' ? '水费（固定）' : '电费（固定）',
        amount,
      });
      handover[`${kind}BillingMode`] = mode;
      return;
    }
    if (!id) throw new BadRequestException('按表计费需选择已结算起算读数');
    const price = input[`${kind}UnitPrice`];
    if (!handover[`${kind}PriceKnown`] && price === undefined)
      throw new BadRequestException('请填写已确认的水电单价');
    const reading = await manager
      .getRepository(MeterReading)
      .findOne({ where: { id }, relations: { meter: true } });
    const type = kind === 'water' ? MeterType.WATER : MeterType.POWER;
    if (
      !reading ||
      reading.meter.roomId !== lease.roomId ||
      reading.meter.type !== type
    )
      throw new BadRequestException('起算读数不属于该房间和表计');
    if (
      dateKeyOf(reading.readingDate) < dateKeyOf(lease.startDate) ||
      (reading.leaseId && reading.leaseId !== lease.id)
    )
      throw new BadRequestException('请选择本租约起租后的已结算终值或入住初值');
    const items = await manager.getRepository(BillItem).find({
      where: {
        name: kind === 'water' ? '水费' : '电费',
        bill: { leaseId: lease.id, status: Not(BillStatus.VOID) },
      },
      order: { periodEnd: 'DESC' },
    });
    if (
      items[0] &&
      dateKeyOf(items[0].periodEnd) !== dateKeyOf(reading.readingDate)
    )
      throw new BadRequestException(
        '所选读数日期应与最后一笔历史水电费用结束日一致，请核对已结算区间',
      );
    if (price !== undefined) lease[`${kind}UnitPrice`] = price;
    handover[`${kind}PriceKnown`] = true;
    handover[`${kind}ReadingId`] = id;
    handover[`${kind}BillingMode`] = mode;
  }

  /** 押金期初只补记一次余额事实（收、退、抵扣），流水方式为空表示非当日现金；已退与已抵扣合计不能超过已收。 */
  private async confirmDeposit(
    manager: EntityManager,
    lease: Lease,
    input: ImportHandoverDto,
    operatorId: string,
    prefix: 'deposit' | 'keyDeposit',
    type: DepositType,
  ) {
    const paid = input[`${prefix}Paid`];
    if (paid === undefined) return;
    const handover = lease.importHandover!;
    if (handover[`${prefix}Known`])
      throw new BadRequestException('押金已确认，不能重复入账');
    if (
      await manager.getRepository(Deposit).existsBy({ leaseId: lease.id, type })
    )
      throw new BadRequestException('该租约已有此押金记录，请通过押金管理办理');
    const refunded = input[`${prefix}Refunded`] ?? 0;
    const deducted = input[`${prefix}Deducted`] ?? 0;
    if (Math.round((refunded + deducted) * 100) > Math.round(paid * 100))
      throw new BadRequestException('已退与已抵扣合计不能超过已收');
    const amount = lease[`${prefix}Amount`] ?? 0;
    const status = openingDepositStatus(amount, paid, refunded, deducted);
    const deposit = await manager.getRepository(Deposit).save({
      leaseId: lease.id,
      type,
      amount,
      paidAmount: paid,
      refundedAmount: refunded,
      deductedAmount: deducted,
      status,
      note: `历史期初余额，截至 ${handover.cutoffDate} 前一日`,
    });
    for (const [transactionType, value] of [
      [DepositTransactionType.CHARGE, paid],
      [DepositTransactionType.REFUND, refunded],
      [DepositTransactionType.DEDUCT, deducted],
    ] as const)
      if (value)
        await manager.getRepository(DepositTransaction).save({
          depositId: deposit.id,
          type: transactionType,
          amount: value,
          method: null,
          operatorId,
          note: '历史期初事实（非当日现金流水）',
        });
    handover[`${prefix}Known`] = true;
  }

  /** 核实期初已收只更新期初事实，无 Payment 现金流水；已发生后续收款则禁止覆盖。 */
  async verifyBill(billId: string, input: VerifyOpeningBillDto) {
    return this.dataSource.transaction(async (manager) => {
      const bill = await manager.getRepository(Bill).findOneBy({ id: billId });
      if (!bill) throw new NotFoundException('历史账单不存在');
      const lease = await manager.getRepository(Lease).findOne({
        where: { id: bill.leaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease?.importHandover)
        throw new BadRequestException('仅导入租约可核实期初已收');
      const result = await this.verifyBillInTransaction(
        manager,
        billId,
        input,
        lease.id,
      );
      lease.importHandover.revision = (lease.importHandover.revision ?? 0) + 1;
      await manager.getRepository(Lease).save(lease);
      return result;
    });
  }

  /** 同份租约的接续确认与账单核实在同一事务提交，拒绝混入其他租约的账单。 */
  private async verifyBillInTransaction(
    manager: EntityManager,
    billId: string,
    input: VerifyOpeningBillDto,
    leaseId?: string,
  ) {
    const bill = await manager.getRepository(Bill).findOne({
      where: { id: billId },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !bill ||
      bill.source !== BillSource.HISTORY ||
      (leaseId && bill.leaseId !== leaseId)
    )
      throw new NotFoundException('历史账单不存在');
    if (
      bill.status !== BillStatus.UNVERIFIED ||
      (await manager.getRepository(Payment).existsBy({ billId }))
    )
      throw new BadRequestException(
        '仅尚未核实且无后续收款的历史账单可核实期初已收',
      );
    if (input.paidAmount > bill.totalAmount)
      throw new BadRequestException('期初已收不能超过减免后应收');
    const dueDate = input.dueDate ? normalizeHistoryDate(input.dueDate) : null;
    if (input.dueDate && !dueDate)
      throw new BadRequestException('应付日期无效');
    bill.openingPaidAmount = input.paidAmount;
    bill.paidAmount = input.paidAmount;
    if (dueDate) bill.dueDate = new Date(`${dueDate}T00:00:00Z`);
    bill.status =
      input.paidAmount >= bill.totalAmount
        ? BillStatus.PAID
        : BillStatus.UNPAID;
    return manager.getRepository(Bill).save(bill);
  }
}
