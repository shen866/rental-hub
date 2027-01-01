import { diagnostic } from '../../../common/utils/diagnostic';
import { datedTermOn } from '../../../shared/dated-rates';
import { CYCLE_MONTHS, Lease } from '../../leases/entities/lease.entity';
import {
  rentChangesForVersion,
  isImportedLeaseManaged,
  LeaseQueryService,
} from '../../leases';
import { randomUUID } from 'node:crypto';
import {
  businessDateStart,
  monthKeyOf,
  monthOf,
  monthShift,
  parseMonthKey,
} from '../../../common/utils/date.util';
import {
  type MeterReadingFilters,
  meterReadingPage,
  roomWithApartment,
  latestLeaseReading,
  previousPhysicalReading,
  readingWithMeter,
  findTenancyReadingAtMonth,
  findTenancyReadingBeforeMonth,
  MeterTransitionDto,
  correctMeterReading,
  saveMeterReading,
  nextUsageOffset,
  billingValue,
  MetersService,
  lockRoomMeters,
} from '../../apartments';
import {
  MeterReadingTaskStatus,
  readingTaskStatusRank,
  resolveReadingTaskStatus,
} from '../utils/reading-task-status';
import { CorrectMeterReadingDto } from '../dto/correct-meter-reading.dto';
import { CorrectMeterReadingResultDto } from '../dto/correct-meter-reading-result.dto';
import {
  MeterReadingBatchItemResultDto,
  RecordMeterReadingsBatchDto,
} from '../dto/record-meter-readings-batch.dto';
import { ListMeterReadingTasksQueryDto } from '../dto/list-meter-reading-tasks-query.dto';
import {
  MeterReadingResponseDto,
  toMeterReadingResponse,
} from '../dto/meter-reading-response.dto';
import { MeterReadingTaskDto } from '../dto/meter-reading-task.dto';
import { utilityAmount } from '../utils/utility-amount';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager, In } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { MeterType } from '../../apartments/entities/meter.entity';
import { BillingEngineService } from './billing-engine.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { AmountConfirmation, BillCategory } from '../entities/receivable.types';
import {
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';

dayjs.extend(utc);

/** 录入抄表入参（每表计每租约每月一条） */
export type RecordMeterReadingInput = {
  roomId: string;
  /** 目标租约；历史月份补抄必填 */
  leaseId?: string;
  /** 读数归属月份（YYYY-MM，可提前录入下月） */
  month: string;
  waterValue?: number;
  powerValue?: number;
  note?: string;
  waterTransition?: MeterTransitionDto;
  powerTransition?: MeterTransitionDto;
  operatorPermissions?: string[];
};

/** 深链定位单租约时的任务枚举窗口（天），确保能定位到请求月份 */
const FOCUS_HORIZON_DAYS = 31;

/** 按表计费的抄表类型：导入租约仅 METERED 模式纳入（INCLUDED/FIXED 不按表计费） */
function billableMeterTypes(lease: Lease): MeterType[] {
  const handover = lease.importHandover;
  const types: MeterType[] = [];
  if (!handover || handover.waterBillingMode === 'METERED')
    types.push(MeterType.WATER);
  if (!handover || handover.powerBillingMode === 'METERED')
    types.push(MeterType.POWER);
  return types;
}

type ReadingHistory = Map<MeterType, Map<string, number>>;

/** 同一请求内只有普通、无变更且出账边界一致的合同可共享日历。 */
function calendarKey(lease: Lease) {
  if (
    lease.importHandover ||
    lease.managementHandoverId ||
    lease.rentChanges?.length
  )
    return lease.id;
  return JSON.stringify([
    lease.startDate,
    lease.billingAnchorDate,
    lease.rentCycle,
    lease.endDate,
    lease.status,
    lease.terminatedAt,
  ]);
}

/** 构造分表抄表任务行（应抄月份、出账日，以及上一期应抄月份的水电读数参照） */
function buildMeterReadingTask(input: {
  lease: Lease;
  byType: ReadingHistory | undefined;
  previousHistory?: ReadingHistory;
  month: Date;
  billingDate: Date;
  previousMonth: Date | null;
  status: MeterReadingTaskStatus;
}): MeterReadingTaskDto {
  const { lease, previousMonth } = input;
  const previousKey = previousMonth ? monthKeyOf(previousMonth) : null;
  const month = monthKeyOf(input.month);
  const previous = (type: MeterType) =>
    previousKey
      ? ((input.previousHistory ?? input.byType)?.get(type)?.get(previousKey) ??
        null)
      : null;
  const next = (type: MeterType) => {
    let found: string | null = null;
    const history = input.byType?.get(type);
    if (!history) return null;
    for (const key of history.keys())
      if (key > month && (!found || key < found)) found = key;
    return found ? { month: found, value: history.get(found) } : null;
  };
  const nextWater = next(MeterType.WATER);
  const nextPower = next(MeterType.POWER);
  return {
    taskId: `${lease.id}:${month}`,
    leaseId: lease.id,
    tenantId: lease.tenantId,
    roomId: lease.roomId,
    roomNo: lease.room.roomNo,
    floor: lease.room.floor ?? null,
    roomStatus: lease.room.status,
    apartmentId: lease.room.apartmentId,
    apartmentName: lease.room.apartment.name,
    month,
    billingDate: input.billingDate,
    startDate: lease.startDate,
    currentWaterValue: input.byType?.get(MeterType.WATER)?.get(month) ?? null,
    currentPowerValue: input.byType?.get(MeterType.POWER)?.get(month) ?? null,
    previousWaterMonth: previousKey,
    previousWaterValue: previous(MeterType.WATER),
    previousPowerMonth: previousKey,
    previousPowerValue: previous(MeterType.POWER),
    nextWaterMonth: nextWater?.month ?? null,
    nextWaterValue: nextWater?.value ?? null,
    nextPowerMonth: nextPower?.month ?? null,
    nextPowerValue: nextPower?.value ?? null,
    readingStatus: input.status,
  };
}

/** 抄表服务：录入读数、查询、可抄表房间任务列表（读数统一挂在分表 Meter 上） */
@Injectable()
export class MeterReadingsService {
  private readonly logger = new Logger(MeterReadingsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly billingEngine: BillingEngineService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly metersService: MetersService,
  ) {}

  /** 按条件查询抄表记录（扁平化公寓/房间/月份归属，便于直接展示） */
  async list(
    filters: MeterReadingFilters,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<MeterReadingResponseDto>> {
    const result = await meterReadingPage(
      this.dataSource,
      filters,
      page,
      pageSize,
    );
    return {
      ...result,
      items: result.items.map(toMeterReadingResponse),
    };
  }

  /** 录入水表、电表或两表读数，并自动重试完成该房间的待抄表账单 */
  async record(input: RecordMeterReadingInput) {
    if (input.waterValue == null && input.powerValue == null)
      throw new BadRequestException('请至少填写一项读数');
    if (
      (input.waterValue == null && input.waterTransition) ||
      (input.powerValue == null && input.powerTransition)
    )
      throw new BadRequestException('换表或回零须填写对应读数');
    if (
      (input.waterTransition || input.powerTransition) &&
      !hasPermission(
        input.operatorPermissions ?? [],
        PERMISSIONS.METER_TRANSITION_CONFIRM,
      )
    )
      throw new BadRequestException('换表或回零必须由管理员确认');
    const room = await roomWithApartment(this.dataSource, input.roomId);
    if (!room) throw new NotFoundException('房间不存在');

    const month = parseMonthKey(input.month);
    const lease = await this.resolveRecordLease(input, room.id, month);

    const waterMeter =
      input.waterValue == null
        ? undefined
        : await this.metersService.findOrCreateRoomMeter(
            room.id,
            MeterType.WATER,
          );
    const powerMeter =
      input.powerValue == null
        ? undefined
        : await this.metersService.findOrCreateRoomMeter(
            room.id,
            MeterType.POWER,
          );

    const baseReading = {
      leaseId: lease?.id ?? null,
      month,
      note: input.note ?? null,
    };
    const { waterReading, powerReading, pendingBillCount, completedBillIds } =
      await this.dataSource.transaction(async (manager) => {
        const waterReading =
          !waterMeter || input.waterValue == null
            ? undefined
            : await saveMeterReading(
                manager,
                {
                  ...baseReading,
                  meterId: waterMeter.id,
                  value: input.waterValue,
                },
                input.waterTransition,
              );
        const powerReading =
          !powerMeter || input.powerValue == null
            ? undefined
            : await saveMeterReading(
                manager,
                {
                  ...baseReading,
                  meterId: powerMeter.id,
                  value: input.powerValue,
                },
                input.powerTransition,
              );
        const pending = await manager.getRepository(Bill).find({
          where: {
            lease: { roomId: room.id },
            category: BillCategory.UTILITY,
            status: BillStatus.PENDING,
            confirmation: In([
              AmountConfirmation.MISSING_READING,
              AmountConfirmation.INVALID_READING,
            ]),
          },
          order: { leaseId: 'ASC', billingCycleStart: 'ASC', id: 'ASC' },
        });
        const statements = new Map<string, string>();
        const completedBillIds: string[] = [];
        for (const fee of pending) {
          const key = `${fee.leaseId}/${String(fee.billingCycleStart)}`;
          const id = statements.get(key) ?? randomUUID();
          statements.set(key, id);
          const result = await this.billingEngine.retryBillBilling(
            fee.id,
            manager,
            undefined,
            id,
          );
          if (result.confirmation === AmountConfirmation.CONFIRMED)
            completedBillIds.push(result.id);
        }
        return {
          waterReading,
          powerReading,
          pendingBillCount: pending.length,
          completedBillIds,
        };
      });

    // 抄表后立即推进该租约出账（幂等）：读数补齐后，此前因「未完成抄表」未能出账的
    // 账单从这里自动续出（统一口径下水电随周期账单出账），不等每日定时任务
    if (lease)
      await this.billingEngine.billUpTo(lease.id).catch((error: unknown) => {
        this.logger.warn(
          `租约 ${lease.id} 抄表后推进出账失败 reason=${diagnostic(error)}`,
        );
      });

    return {
      waterReading,
      powerReading,
      lease,
      room,
      pendingBillCount,
      completedBillIds,
    };
  }

  /** 只读获取终读试算依据，包括最近表盘值和按当期表盘口径折算的计费起点。 */
  async finalMeterContext(
    lease: Lease,
    type: MeterType,
    tailStart: Date,
    terminateDate: Date,
    manager: EntityManager,
  ) {
    const field =
      type === MeterType.WATER ? 'waterUnitPrice' : 'powerUnitPrice';
    const unitPrice = datedTermOn(
      terminateDate,
      field,
      lease[field],
      rentChangesForVersion(lease),
    );
    const meter = await this.metersService.findRoomMeter(
      lease.roomId,
      type,
      manager,
    );
    if (!meter)
      return {
        unitPrice,
        previousValue: null,
        previousMonth: null,
        billingStartValue: null,
      };
    const finalMonth = monthOf(terminateDate);
    const lastBilledMonth = monthOf(tailStart);
    const latest = await latestLeaseReading(
      manager,
      meter.id,
      lease.id,
      finalMonth,
    );
    const current =
      latest && monthKeyOf(latest.month) === monthKeyOf(finalMonth)
        ? latest
        : null;
    const sameMonth = finalMonth <= lastBilledMonth;
    const base =
      sameMonth && current
        ? current
        : await this.previousTailReading(
            manager,
            meter.id,
            lease,
            finalMonth,
            lastBilledMonth,
          );
    const baseline = base ? billingValue(base) : meter.initialValue;
    // 跨月新记录沿用物理表的衔接量，与 saveMeterReading 登记普通读数的规则一致。
    const offsetSource =
      current ??
      (!sameMonth
        ? await previousPhysicalReading(manager, meter.id, finalMonth)
        : null);
    return {
      unitPrice,
      previousValue: latest?.value ?? base?.value ?? meter.initialValue,
      previousMonth: latest
        ? monthKeyOf(latest.month)
        : base
          ? monthKeyOf(base.month)
          : null,
      billingStartValue:
        baseline == null
          ? null
          : subMoney(baseline, offsetSource?.usageOffset ?? 0),
    };
  }

  /** 同月尚未抄表时从前次读数起算，跨月优先使用最近已出账月份的读数。 */
  private async previousTailReading(
    manager: EntityManager,
    meterId: string,
    lease: Lease,
    finalMonth: Date,
    lastBilledMonth: Date,
  ) {
    const leaseId = lease.id;
    if (finalMonth > lastBilledMonth) {
      const billed = await findTenancyReadingAtMonth(
        manager,
        meterId,
        lastBilledMonth,
        { leaseId },
      );
      if (billed) return billed;
    }
    const prior = await findTenancyReadingBeforeMonth(
      manager,
      meterId,
      finalMonth,
      { leaseId },
    );
    // 自动接续首月终读只能沿用明确关联的旧约末期，不能回退到其他租客的读数。
    if (
      prior ||
      !lease.renewedFromLeaseId ||
      !lease.openingUsageFrom ||
      monthKeyOf(finalMonth) !== monthKeyOf(lease.startDate)
    )
      return prior;
    return findTenancyReadingAtMonth(
      manager,
      meterId,
      monthOf(lease.openingUsageFrom),
      { leaseId: lease.renewedFromLeaseId },
    );
  }

  /**
   * 退租终表读数：按退租日终读结算尾期水电并返回应计金额。
   * 终读月晚于最后出账月时，终读作为该月读数入账，尾期 = 终读月 − 最后出账月读数；
   * 同月退租时当月用量已随周期账单出账，尾期只轧差「终读 − 当月已出账读数」，
   * 当月尚无读数（账单缺读数）时终读直接入账、上期取上一月读数，差额计入尾期。
   * 同月已有读数时以已有读数为止、终读为当前值轧差，不重复写入（重复读数校验由 saveMeterReading 兜底）。
   */
  async recordFinalReading(input: {
    checkoutId?: string;
    lease: Lease;
    type: MeterType;
    tailStart: Date;
    finalValue: number;
    transition?: MeterTransitionDto;
    note?: string;
    terminateDate: Date;
    manager: EntityManager;
  }): Promise<number> {
    const { lease, type, tailStart, finalValue, terminateDate, manager } =
      input;
    const meter = await this.metersService.findOrCreateRoomMeter(
      lease.roomId,
      type,
      manager,
    );
    const tenancy = { leaseId: lease.id };
    const finalMonth = monthOf(terminateDate);
    const lastBilledMonth = monthOf(tailStart);
    const field =
      type === MeterType.WATER ? 'waterUnitPrice' : 'powerUnitPrice';
    const unitPrice = datedTermOn(
      terminateDate,
      field,
      lease[field],
      rentChangesForVersion(lease),
    );

    if (finalMonth <= lastBilledMonth) {
      const monthReading = await findTenancyReadingAtMonth(
        manager,
        meter.id,
        finalMonth,
        tenancy,
      );
      if (monthReading)
        return utilityAmount(
          billingValue(monthReading),
          addMoney(
            finalValue,
            nextUsageOffset(monthReading, finalValue, input.transition),
          ),
          unitPrice,
        );
    }

    const current = await saveMeterReading(
      manager,
      {
        meterId: meter.id,
        leaseId: lease.id,
        month: finalMonth,
        finalCheckoutId: input.checkoutId,
        value: finalValue,
        note: input.note,
      },
      input.transition,
    );
    const previous = await this.previousTailReading(
      manager,
      meter.id,
      lease,
      finalMonth,
      lastBilledMonth,
    );
    return utilityAmount(
      previous ? billingValue(previous) : meter.initialValue,
      finalMonth <= lastBilledMonth && !input.transition
        ? finalValue
        : billingValue(current),
      unitPrice,
    );
  }

  /**
   * 更正房间分表读数（限改表盘读数/归属月份）：留痕后重算该房间受影响账单，
   * 已收款或已退租结算的账单同样重算并回写状态，不按账单状态阻断。
   */
  async correct(
    readingId: string,
    input: CorrectMeterReadingDto,
    userId: string,
  ): Promise<CorrectMeterReadingResultDto> {
    if (input.value === undefined && input.month === undefined)
      throw new BadRequestException('请至少修改读数或月份');

    const target = await readingWithMeter(this.dataSource, readingId);
    if (!target) throw new NotFoundException('抄表读数不存在');
    if (target.masterLeaseId || !target.meter?.roomId)
      throw new BadRequestException('仅房间分表读数支持更正');
    const roomId = target.meter.roomId;

    return this.dataSource.transaction(async (manager) => {
      await lockRoomMeters(manager, roomId);
      const reading = await correctMeterReading(manager, readingId, {
        value: input.value,
        month: input.month ? parseMonthKey(input.month) : undefined,
        reason: input.reason,
        userId,
      });
      const recalculatedBillIds =
        await this.billingEngine.recalculateReadingCharges(
          reading,
          target.meter.type,
          manager,
          {
            reason: input.reason,
            userId,
          },
        );
      return { reading, recalculatedBillIds };
    });
  }

  /**
   * 批量录入读数：逐房间独立提交（复用 record 的事务与账单重试），
   * 单个房间的业务校验失败只标记该条，不影响其他房间。
   */
  async recordBatch(
    input: RecordMeterReadingsBatchDto,
    operatorPermissions?: string[],
  ): Promise<MeterReadingBatchItemResultDto[]> {
    const results: MeterReadingBatchItemResultDto[] = [];
    for (const item of input.readings) {
      try {
        await this.record({ ...item, operatorPermissions });
        results.push({ roomId: item.roomId, success: true });
      } catch (error) {
        if (!(
          error instanceof BadRequestException ||
          error instanceof NotFoundException
        ))
          throw error;
        results.push({
          roomId: item.roomId,
          success: false,
          error: error.message,
        });
      }
    }
    return results;
  }

  /**
   * 列出分表抄表任务：每个租约的每个应抄月份（水电合并）一条，只保留按表计费且读数未齐的任务。
   * 生成口径与出账引擎一致：应抄月份 = 出账序列每个出账日需要的「本期 + 上期」月份；
   * 导入租约 INCLUDE/FIXED 计费的水电不产生任务。
   * 额外以「待抄表账单」反查补齐：非生效租约、出账日历外的缺读数月份也会生成补录任务；
   * 读数齐全但仍待抄表（读数倒退）生成 INVALID（读数异常）任务，引导到更正。
   * upcomingDays 控制是否列入尚未到期的任务（不传只列已到期/逾期）；leaseId 供深链定位单租约。
   * 排序：缺初始读数 > 任务逾期 > 读数异常 > 待抄表，同状态按出账日升序。
   */
  async listTasks(
    query: ListMeterReadingTasksQueryDto,
  ): Promise<PaginatedResult<MeterReadingTaskDto>> {
    const activeLeases = query.leaseId
      ? await this.findFocusLeases(query.leaseId)
      : await this.leaseQueries.findActive(
          { room: { apartment: true } },
          query,
        );

    // 待抄表账单反查：把非生效租约、出账日历外的缺读数月份也纳入任务，并识别读数异常
    const relevantBills = (
      await this.bills().find({
        // 先读待抄费用，再批量载入关联。避免为少量或空结果编译所有账单、合同的虚拟列。
        select: {
          id: true,
          leaseId: true,
          billingDate: true,
          billingCycleStart: true,
          meterCycleMonths: true,
          category: true,
          confirmation: true,
        },
        where: {
          status: BillStatus.PENDING,
          ...(query.leaseId ? { leaseId: query.leaseId } : {}),
        },
        relationLoadStrategy: 'query',
        relations: { lease: { room: { apartment: true } } },
      })
    ).filter((bill) => {
      const lease = bill.lease;
      if (
        !lease ||
        lease.managementHandoverId ||
        !isImportedLeaseManaged(lease.importHandover)
      )
        return false;
      if (query.leaseId) return bill.leaseId === query.leaseId;
      if (query.apartmentId && lease.room?.apartmentId !== query.apartmentId)
        return false;
      if (
        query.keyword &&
        !lease.room?.roomNo?.toLowerCase().includes(query.keyword.toLowerCase())
      )
        return false;
      return true;
    });

    const leaseById = new Map<string, Lease>();
    for (const lease of activeLeases) leaseById.set(lease.id, lease);
    for (const bill of relevantBills)
      if (bill.lease) leaseById.set(bill.lease.id, bill.lease);
    const leases = [...leaseById.values()];
    if (leases.length === 0) return { items: [], total: 0 };

    // 续租首期上期读数仍归原租约。先批量补齐原租约，不将它们加入本期出账日历。
    const previousIds = new Set<string>();
    for (const lease of leases) {
      if (
        lease.renewedFromLeaseId &&
        lease.openingUsageFrom &&
        !leaseById.has(lease.renewedFromLeaseId)
      )
        previousIds.add(lease.renewedFromLeaseId);
    }
    if (previousIds.size) {
      for (const owner of await this.leaseQueries.findReadingOwners([
        ...previousIds,
      ]))
        leaseById.set(owner.id, owner);
    }
    const historyByLease = await this.readingHistory([...leaseById.keys()]);
    const calendars = new Map<
      string,
      ReturnType<BillingEngineService['getRequiredReadingMonths']>
    >();
    const today = dayjs.utc(businessDateStart()).startOf('day');
    const upcomingDays = query.upcomingDays ?? 0;
    const horizon = today.add(
      query.leaseId ? Math.max(upcomingDays, FOCUS_HORIZON_DAYS) : upcomingDays,
      'day',
    );

    const endExclusive = horizon.add(1, 'day').valueOf();
    const items: MeterReadingTaskDto[] = [];
    const seen = new Set<string>();
    const push = (task: MeterReadingTaskDto) => {
      if (seen.has(task.taskId)) return;
      seen.add(task.taskId);
      items.push(task);
    };

    // 1) 出账日历应抄月份（含未来 upcomingDays 窗口内的任务）
    for (const lease of leases) {
      const billableTypes = billableMeterTypes(lease);
      if (billableTypes.length === 0) continue;
      const byType = historyByLease.get(lease.id);
      const hasAnyReading = !!byType?.size;
      const key = calendarKey(lease);
      let required = calendars.get(key);
      if (!required) {
        required = this.billingEngine.getRequiredReadingMonths(
          lease,
          horizon.toDate(),
        );
        if (query.leaseId && lease.terminatedAt && !lease.occupiesRoom) {
          // 交接时刻不属于原约，按上海时间最后一毫秒确定可补抄月份。
          const lastDay = businessDateStart(
            new Date(lease.terminatedAt.getTime() - 1),
          );
          const lastMonth = monthOf(lastDay);
          required = required.filter((entry) => entry.month <= lastMonth);
          if (
            lastMonth >= monthOf(lease.startDate) &&
            !required.some(
              (entry) => entry.month.getTime() === lastMonth.getTime(),
            )
          )
            required.push({ month: lastMonth, billingDate: lastDay });
        }
        calendars.set(key, required);
      }
      required.forEach((entry, index) => {
        if (entry.billingDate.getTime() >= endExclusive) return;
        const month = entry.month.toISOString().slice(0, 7);
        if (billableTypes.every((type) => byType?.get(type)?.has(month)))
          return;
        const opening =
          lease.renewedFromLeaseId &&
          lease.openingUsageFrom &&
          monthKeyOf(lease.startDate) === month;
        push(
          buildMeterReadingTask({
            lease,
            byType,
            previousHistory: opening
              ? historyByLease.get(lease.renewedFromLeaseId!)
              : undefined,
            month: entry.month,
            billingDate: entry.billingDate,
            // 上一期参照取应抄序列的前一期（首期无参照），连续缺抄时不回落到更早旧读数
            previousMonth: opening
              ? monthOf(lease.openingUsageFrom!)
              : index > 0
                ? required[index - 1].month
                : null,
            status: resolveReadingTaskStatus({
              missingInitial: !opening && !hasAnyReading && index === 0,
              overdue: dayjs.utc(entry.billingDate).isBefore(today, 'day'),
              ready: false,
            }),
          }),
        );
      });
    }

    // 2) 待抄表账单反查：补齐出账日历外的缺读数月份；读数齐全仍待抄表则标记为读数异常
    for (const bill of relevantBills) {
      const lease = bill.lease;
      if (!lease) continue;
      const billableTypes = billableMeterTypes(lease);
      if (billableTypes.length === 0) continue;
      const byType = historyByLease.get(lease.id);
      const cycle = bill.meterCycleMonths ?? CYCLE_MONTHS[lease.rentCycle];
      const currentMonth = monthOf(bill.billingCycleStart);
      const opening =
        lease.openingUsageFrom &&
        lease.renewedFromLeaseId &&
        monthKeyOf(lease.startDate) === monthKeyOf(bill.billingCycleStart);
      const previousMonth = opening
        ? monthOf(lease.openingUsageFrom!)
        : monthShift(currentMonth, -cycle);
      const previousId = opening ? lease.renewedFromLeaseId! : lease.id;
      const missing = (month: Date, ownerId: string) =>
        billableTypes.some(
          (type) =>
            !historyByLease.get(ownerId)?.get(type)?.has(monthKeyOf(month)),
        );
      const status = resolveReadingTaskStatus({
        missingInitial: false,
        overdue: dayjs.utc(bill.billingDate).isBefore(today, 'day'),
        ready: false,
      });
      if (missing(previousMonth, previousId)) {
        const owner = leaseById.get(previousId);
        if (owner) {
          push(
            buildMeterReadingTask({
              lease: owner,
              byType: historyByLease.get(previousId),
              month: previousMonth,
              billingDate: bill.billingDate,
              previousMonth: monthShift(previousMonth, -cycle),
              status,
            }),
          );
        }
      }
      if (missing(currentMonth, lease.id)) {
        push(
          buildMeterReadingTask({
            lease,
            byType,
            month: currentMonth,
            previousHistory: historyByLease.get(previousId),
            billingDate: bill.billingDate,
            previousMonth,
            status,
          }),
        );
      } else if (
        [bill].some(
          (item) =>
            item.category === BillCategory.UTILITY &&
            item.confirmation === AmountConfirmation.INVALID_READING,
        )
      ) {
        push(
          buildMeterReadingTask({
            lease,
            byType,
            month: currentMonth,
            previousHistory: historyByLease.get(previousId),
            billingDate: bill.billingDate,
            previousMonth,
            status: MeterReadingTaskStatus.INVALID,
          }),
        );
      }
    }

    items.sort((a, b) => {
      const byStatus =
        readingTaskStatusRank(a.readingStatus) -
        readingTaskStatusRank(b.readingStatus);
      if (byStatus !== 0) return byStatus;
      const byBilling = dayjs.utc(a.billingDate).diff(dayjs.utc(b.billingDate));
      return byBilling !== 0 ? byBilling : a.taskId.localeCompare(b.taskId);
    });
    return { items, total: items.length };
  }

  /** 只读取任务涉及的分表月份和读数，不实例化整栋房间历任租客的读数实体。 */
  private async readingHistory(leaseIds: string[]) {
    const readings = await this.dataSource.query<
      Array<{ leaseId: string; type: MeterType; month: string; value: number }>
    >(
      `SELECT r."leaseId",m.type,to_char(r.month,'YYYY-MM') AS month,r.value::float8 AS value
       FROM meter_readings r JOIN meters m ON m.id=r."meterId"
       JOIN leases l ON l.id=r."leaseId" AND l."roomId"=m."roomId"
       WHERE r."leaseId"=ANY($1::uuid[]) AND r."masterLeaseId" IS NULL
       AND r."deletedAt" IS NULL AND m."deletedAt" IS NULL`,
      [leaseIds],
    );

    const history = new Map<string, ReadingHistory>();
    for (const row of readings) {
      const types =
        history.get(row.leaseId) ?? new Map<MeterType, Map<string, number>>();
      const values = types.get(row.type) ?? new Map<string, number>();
      values.set(row.month, row.value);
      types.set(row.type, values);
      history.set(row.leaseId, types);
    }
    return history;
  }

  private bills() {
    return this.dataSource.getRepository(Bill);
  }

  /** 解析读数归属租约：历史月份必须显式指定，且目标租约须覆盖该房间与读数月份。 */
  private async resolveRecordLease(
    input: RecordMeterReadingInput,
    roomId: string,
    month: Date,
  ): Promise<Lease | null> {
    const historical = month < monthOf(businessDateStart());
    if (historical && !input.leaseId)
      throw new BadRequestException('历史月份补抄必须指定目标租约');
    if (!input.leaseId)
      return this.leaseQueries.findByRoomOnDate(roomId, businessDateStart());

    const lease = await this.leaseQueries.findById(input.leaseId);
    if (!lease) throw new NotFoundException('目标租约不存在');
    if (lease.roomId !== roomId)
      throw new BadRequestException('目标租约不属于该房间');
    // 占用结束时刻不含在原租约内，上海月初零点交接时当月归新约。
    const pastEnd =
      lease.endDate &&
      !lease.occupiesRoom &&
      (lease.terminatedAt
        ? lease.terminatedAt <= new Date(input.month + '-01T00:00:00+08:00')
        : month > monthOf(lease.endDate));
    if (month < monthOf(lease.startDate) || pastEnd)
      throw new BadRequestException('读数月份不在目标租约合同区间内');
    return lease;
  }

  /** 深链定位：取单个租约（放宽窗口枚举其全部应抄月份），不存在时返回空 */
  private async findFocusLeases(leaseId: string): Promise<Lease[]> {
    const lease = await this.leaseQueries.findById(leaseId, {
      room: { apartment: true },
    });
    return lease && !lease.managementHandoverId ? [lease] : [];
  }
}
