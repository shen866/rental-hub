import {
  CorrectMeterReadingDto,
  correctMeterReading,
  MeterTransitionDto,
  saveMeterReading,
} from '../../bills';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, In } from 'typeorm';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import {
  businessDateStart,
  monthKeyOf,
  monthOf,
  monthShift,
  parseMonthKey,
} from '../../../common/utils/date.util';
import {
  findTenancyReadingAfterMonthInList,
  findTenancyReadingAtMonthInList,
} from '../../../common/utils/meter-readings';
import {
  MeterReadingTaskStatus,
  readingTaskStatusRank,
  resolveReadingTaskStatus,
} from '../../../common/utils/reading-task-status';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import {
  MasterLease,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import { CYCLE_MONTHS } from '../../leases/entities/lease.entity';
import { MasterLeaseQueryService } from '../../master-leases';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { CorrectMasterMeterReadingResultDto } from '../dto/correct-master-meter-reading-result.dto';
import { MasterLeaseReadingTaskDto } from '../dto/master-lease-reading-task.dto';
import { ListMasterMeterReadingTasksQueryDto } from '../dto/list-master-meter-reading-tasks-query.dto';
import { ExpenseCategory } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';

dayjs.extend(utc);

/** 深链定位单合同时的任务枚举窗口（天），确保能定位到请求月份 */
const FOCUS_HORIZON_DAYS = 31;

/** 构造总表抄表任务行（应抄月份、出账日，以及上一期应抄月份的水电读数参照） */
function buildMasterReadingTask(input: {
  masterLease: MasterLease;
  byType: Map<MeterType, MeterReading[]> | undefined;
  month: Date;
  billingDate: Date;
  previousMonth: Date | null;
  status: MeterReadingTaskStatus;
}): MasterLeaseReadingTaskDto {
  const { masterLease, previousMonth } = input;
  const previous = (type: MeterType) =>
    previousMonth
      ? findTenancyReadingAtMonthInList(
          input.byType?.get(type),
          previousMonth,
          {
            masterLeaseId: masterLease.id,
          },
        )
      : null;
  const previousWater = previous(MeterType.WATER);
  const previousPower = previous(MeterType.POWER);
  const next = (type: MeterType) =>
    findTenancyReadingAfterMonthInList(input.byType?.get(type), input.month, {
      masterLeaseId: masterLease.id,
    });
  const nextWater = next(MeterType.WATER);
  const nextPower = next(MeterType.POWER);
  return {
    taskId: `${masterLease.id}:${monthKeyOf(input.month)}`,
    masterLeaseId: masterLease.id,
    apartmentId: masterLease.apartmentId,
    apartmentName: masterLease.apartment?.name ?? '未知公寓',
    landlordName: masterLease.landlord?.name ?? '未知房东',
    month: monthKeyOf(input.month),
    billingDate: input.billingDate,
    startDate: masterLease.startDate,
    previousWaterMonth: previousMonth ? monthKeyOf(previousMonth) : null,
    previousWaterValue: previousWater?.value ?? null,
    previousPowerMonth: previousMonth ? monthKeyOf(previousMonth) : null,
    previousPowerValue: previousPower?.value ?? null,
    nextWaterMonth: nextWater ? monthKeyOf(nextWater.month) : null,
    nextWaterValue: nextWater?.value ?? null,
    nextPowerMonth: nextPower ? monthKeyOf(nextPower.month) : null,
    nextPowerValue: nextPower?.value ?? null,
    readingStatus: input.status,
  };
}

/** 总表抄表入参（每拿房合同每月一条；month 为 YYYY-MM，可提前录入下月） */
export type RecordMasterMeterReadingInput = {
  /** 读数归属月份（YYYY-MM） */
  month: string;
  waterValue: number;
  powerValue: number;
  note?: string;
  waterTransition?: MeterTransitionDto;
  powerTransition?: MeterTransitionDto;
};

/** 总表抄表服务（masterMeter.record）：录入读数并回写应付水电（PENDING→UNPAID） */
@Injectable()
export class MasterMeterService {
  private readonly logger = new Logger(MasterMeterService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeaseQueries: MasterLeaseQueryService,
    private readonly metersService: MetersService,
    private readonly expenseEngine: ExpenseEngineService,
  ) {}

  private meterReadings() {
    return this.dataSource.getRepository(MeterReading);
  }

  private expenses() {
    return this.dataSource.getRepository(Expense);
  }

  /** 录入总表读数（归属拿房合同），并自动重试该合同水电金额为 0 的未结清应付 */
  async record(masterLeaseId: string, input: RecordMasterMeterReadingInput) {
    const masterLease = await this.masterLeaseQueries.findById(masterLeaseId);
    if (!masterLease) throw new NotFoundException('拿房合同不存在');

    const month = parseMonthKey(input.month);
    const waterMeter = await this.metersService.findOrCreateApartmentMeter(
      masterLease.apartmentId,
      MeterType.WATER,
    );
    const powerMeter = await this.metersService.findOrCreateApartmentMeter(
      masterLease.apartmentId,
      MeterType.POWER,
    );

    const baseReading = {
      masterLeaseId: masterLease.id,
      leaseId: null,
      month,
      note: input.note ?? null,
    };
    const { waterReading, powerReading } = await this.dataSource.transaction(
      async (manager) => {
        const waterReading = await saveMeterReading(
          manager,
          { ...baseReading, meterId: waterMeter.id, value: input.waterValue },
          input.waterTransition,
        );
        const powerReading = await saveMeterReading(
          manager,
          { ...baseReading, meterId: powerMeter.id, value: input.powerValue },
          input.powerTransition,
        );
        return { waterReading, powerReading };
      },
    );

    // 重试该合同水电金额为 0 的未结清应付
    const pendingExpenses = await this.expenses().find({
      where: {
        masterLeaseId: masterLease.id,
        status: In([ExpenseStatus.UNPAID, ExpenseStatus.PENDING]),
        items: { category: ExpenseCategory.UTILITY, amount: 0 },
      },
    });
    const retried = await Promise.all(
      pendingExpenses.map((expense) =>
        this.expenseEngine
          .retryExpenseBilling(expense.id)
          .catch((error: unknown) => {
            this.logger.warn(`重试应付 ${expense.id} 出账失败`, error as Error);
            return null;
          }),
      ),
    );

    return {
      waterReading,
      powerReading,
      masterLease,
      pendingExpenseCount: pendingExpenses.length,
      completedExpenseIds: retried
        .filter((expense): expense is Expense => !!expense)
        .map((expense) => expense.id),
    };
  }

  /** 更正总表读数，并按 MasterLease → Meter → Expense 锁序重算应付与追回多付差额。 */
  async correct(
    readingId: string,
    input: CorrectMeterReadingDto,
    userId: string,
  ): Promise<CorrectMasterMeterReadingResultDto> {
    if (input.value === undefined && input.month === undefined)
      throw new BadRequestException('请至少修改读数或月份');
    const target = await this.meterReadings().findOne({
      where: { id: readingId },
      relations: { meter: true },
    });
    if (!target) throw new NotFoundException('抄表读数不存在');
    if (!target.masterLeaseId || !target.meter?.apartmentId)
      throw new BadRequestException('仅拿房合同总表读数支持此更正入口');

    return this.dataSource.transaction(async (manager) => {
      const masterLease = await manager.getRepository(MasterLease).findOne({
        where: { id: target.masterLeaseId! },
        lock: { mode: 'pessimistic_write' },
      });
      if (!masterLease) throw new NotFoundException('拿房合同不存在');
      const reading = await correctMeterReading(manager, readingId, {
        value: input.value,
        month: input.month ? parseMonthKey(input.month) : undefined,
        reason: input.reason,
        userId,
      });
      const result =
        await this.expenseEngine.recalculateMasterLeaseUtilityExpenses(
          masterLease.id,
          manager,
          { reason: input.reason, userId },
        );
      return { reading, ...result };
    });
  }

  /**
   * 总表抄表任务列表：房东直缴合同排除；每个应抄月份（水电合并）一条，只保留读数未齐的任务。
   * 生成口径与应付出账引擎一致；并以待抄表应付反查补齐非生效合同、出账日历外的缺读数月份。
   * upcomingDays 控制是否列入未到期任务；masterLeaseId 供深链定位单合同。
   * 排序：缺初始读数 > 任务逾期 > 待抄表，同状态按出账日升序。
   */
  async listTasks(
    query: ListMasterMeterReadingTasksQueryDto = {},
  ): Promise<PaginatedResult<MasterLeaseReadingTaskDto>> {
    const effectiveLeases = (
      await this.masterLeaseQueries.findEffective({
        apartment: true,
        landlord: true,
      })
    ).filter(
      (masterLease) =>
        masterLease.utilityBillingMode !== UtilityBillingMode.LANDLORD_BILL &&
        (!query.masterLeaseId || masterLease.id === query.masterLeaseId) &&
        (!query.apartmentId || masterLease.apartmentId === query.apartmentId),
    );

    // 待抄表应付反查：把非生效合同、出账日历外的缺读数月份也纳入任务
    const relevantExpenses = (
      await this.expenses().find({
        where: { status: ExpenseStatus.PENDING },
        relations: { masterLease: { apartment: true, landlord: true } },
      })
    ).filter((expense) => {
      const masterLease = expense.masterLease;
      if (
        !masterLease ||
        masterLease.utilityBillingMode === UtilityBillingMode.LANDLORD_BILL
      )
        return false;
      if (query.masterLeaseId)
        return expense.masterLeaseId === query.masterLeaseId;
      if (query.apartmentId && masterLease.apartmentId !== query.apartmentId)
        return false;
      return true;
    });

    const leaseById = new Map<string, MasterLease>();
    for (const masterLease of effectiveLeases)
      leaseById.set(masterLease.id, masterLease);
    for (const expense of relevantExpenses)
      if (expense.masterLease)
        leaseById.set(expense.masterLease.id, expense.masterLease);
    const masterLeases = [...leaseById.values()];
    if (masterLeases.length === 0) return { items: [], total: 0 };

    // 各合同公寓的水/电总表，一次汇总后在内存中按表计分组读数
    const meters = await Promise.all(
      masterLeases.flatMap((masterLease) => [
        this.metersService.findApartmentMeter(
          masterLease.apartmentId,
          MeterType.WATER,
        ),
        this.metersService.findApartmentMeter(
          masterLease.apartmentId,
          MeterType.POWER,
        ),
      ]),
    );
    const meterTypeById = new Map<string, MeterType>();
    for (const meter of meters)
      if (meter) meterTypeById.set(meter.id, meter.type);
    const meterIds = [...meterTypeById.keys()];
    const readings =
      meterIds.length > 0
        ? await this.meterReadings().find({
            where: { meterId: In(meterIds) },
            order: { month: 'DESC', createdAt: 'DESC' },
          })
        : [];
    // 按合同聚合：读数链（取上一期读数参考）与「表计|月份」存在性（判断本期是否已抄）
    const historyByLease = new Map<string, Map<MeterType, MeterReading[]>>();
    const recordedMonths = new Map<string, Set<string>>();
    for (const reading of readings) {
      const masterLeaseId = reading.masterLeaseId;
      const type = meterTypeById.get(reading.meterId);
      if (!masterLeaseId || !type) continue;
      const byType =
        historyByLease.get(masterLeaseId) ??
        new Map<MeterType, MeterReading[]>();
      const list = byType.get(type) ?? [];
      list.push(reading);
      byType.set(type, list);
      historyByLease.set(masterLeaseId, byType);
      const months = recordedMonths.get(masterLeaseId) ?? new Set<string>();
      months.add(`${type}|${monthKeyOf(reading.month)}`);
      recordedMonths.set(masterLeaseId, months);
    }

    const today = dayjs.utc(businessDateStart()).startOf('day');
    const upcomingDays = query.upcomingDays ?? 0;
    const horizon = today.add(
      query.masterLeaseId
        ? Math.max(upcomingDays, FOCUS_HORIZON_DAYS)
        : upcomingDays,
      'day',
    );

    const items: MasterLeaseReadingTaskDto[] = [];
    const seen = new Set<string>();
    const push = (task: MasterLeaseReadingTaskDto) => {
      if (seen.has(task.taskId)) return;
      seen.add(task.taskId);
      items.push(task);
    };

    // 1) 出账日历应抄月份（含未来 upcomingDays 窗口内的任务）
    for (const masterLease of masterLeases) {
      const byType = historyByLease.get(masterLease.id);
      const recorded = recordedMonths.get(masterLease.id);
      const hasAnyReading = (recorded?.size ?? 0) > 0;
      const required = this.expenseEngine.getRequiredReadingMonths(
        masterLease,
        horizon.toDate(),
      );
      required.forEach((entry, index) => {
        if (dayjs.utc(entry.billingDate).isAfter(horizon, 'day')) return;
        const complete =
          recorded?.has(`${MeterType.WATER}|${monthKeyOf(entry.month)}`) &&
          recorded?.has(`${MeterType.POWER}|${monthKeyOf(entry.month)}`);
        if (complete) return;
        push(
          buildMasterReadingTask({
            masterLease,
            byType,
            month: entry.month,
            billingDate: entry.billingDate,
            // 上一期参照取应抄序列的前一期（首期无参照），连续缺抄时不回落到更早旧读数
            previousMonth: index > 0 ? required[index - 1].month : null,
            status: resolveReadingTaskStatus({
              missingInitial: !hasAnyReading && index === 0,
              overdue: dayjs.utc(entry.billingDate).isBefore(today, 'day'),
              ready: false,
            }),
          }),
        );
      });
    }

    // 2) 待抄表应付反查：补齐出账日历外的缺读数月份
    for (const expense of relevantExpenses) {
      const masterLease = expense.masterLease;
      if (!masterLease) continue;
      const byType = historyByLease.get(masterLease.id);
      const recorded = recordedMonths.get(masterLease.id);
      const cycle = CYCLE_MONTHS[masterLease.rentCycle];
      const currentMonth = monthOf(expense.billingDate);
      const previousMonth = monthShift(currentMonth, -cycle);
      const missing = (month: Date) =>
        !recorded?.has(`${MeterType.WATER}|${monthKeyOf(month)}`) ||
        !recorded?.has(`${MeterType.POWER}|${monthKeyOf(month)}`);
      const status = resolveReadingTaskStatus({
        missingInitial: false,
        overdue: dayjs.utc(expense.billingDate).isBefore(today, 'day'),
        ready: false,
      });
      if (missing(previousMonth))
        push(
          buildMasterReadingTask({
            masterLease,
            byType,
            month: previousMonth,
            billingDate: expense.billingDate,
            previousMonth: monthShift(previousMonth, -cycle),
            status,
          }),
        );
      if (missing(currentMonth))
        push(
          buildMasterReadingTask({
            masterLease,
            byType,
            month: currentMonth,
            billingDate: expense.billingDate,
            previousMonth,
            status,
          }),
        );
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
}
