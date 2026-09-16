import { MeterTransitionDto } from '../../bills';
import { saveMeterReading } from '../../bills';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, In } from 'typeorm';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import {
  businessDateStart,
  monthKeyOf,
  parseMonthKey,
} from '../../../common/utils/date.util';
import { findTenancyReadingAtMonthInList } from '../../../common/utils/meter-readings';
import {
  readingTaskStatusRank,
  resolveReadingTaskStatus,
} from '../../../common/utils/reading-task-status';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import {
  MasterLease,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import { MasterLeaseQueryService } from '../../master-leases';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { MasterLeaseReadingTaskDto } from '../dto/master-lease-reading-task.dto';
import { ExpenseCategory } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';

dayjs.extend(utc);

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

  /**
   * 判断下次出账的总表读数是否已抄齐：首期（出账日未晚于起租日）视为齐全，
   * 其余要求出账月已有本合同的水、电读数（出账 = 出账月读数 − 上期月读数，与应收侧同口径）。
   */
  private isMasterReadyForBillingDate(
    masterLease: MasterLease,
    nextBillingDate: Date,
    waterReadings?: MeterReading[],
    powerReadings?: MeterReading[],
  ): boolean {
    if (
      !dayjs
        .utc(nextBillingDate)
        .isAfter(dayjs.utc(masterLease.startDate), 'day')
    )
      return true;
    const tenancy = { masterLeaseId: masterLease.id };
    return (
      !!findTenancyReadingAtMonthInList(
        waterReadings,
        nextBillingDate,
        tenancy,
      ) &&
      !!findTenancyReadingAtMonthInList(powerReadings, nextBillingDate, tenancy)
    );
  }

  /**
   * 总表抄表任务列表：生效拿房合同（房东直缴无需抄表，排除）+ 最新总表读数 +
   * 抄表任务状态，按抄表紧急程度排序：缺初始读数 > 任务逾期 > 待抄表（近出账日在前）> 本月已抄。
   */
  async listTasks(): Promise<PaginatedResult<MasterLeaseReadingTaskDto>> {
    const masterLeases = (
      await this.masterLeaseQueries.findEffective({
        apartment: true,
        landlord: true,
      })
    ).filter(
      (masterLease) =>
        masterLease.utilityBillingMode !== UtilityBillingMode.LANDLORD_BILL,
    );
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
    const meterIds = meters
      .filter((meter): meter is NonNullable<typeof meter> => !!meter)
      .map((meter) => meter.id);
    const readings =
      meterIds.length > 0
        ? await this.meterReadings().find({
            where: { meterId: In(meterIds) },
            order: { month: 'DESC', createdAt: 'DESC' },
          })
        : [];
    const readingsByMeter = new Map<string, MeterReading[]>();
    for (const reading of readings) {
      const list = readingsByMeter.get(reading.meterId) ?? [];
      list.push(reading);
      readingsByMeter.set(reading.meterId, list);
    }

    // 缺初始读数：签约以来无任何归属本合同的读数；任务逾期：存在待抄表应付（出账时读数不齐）
    const [countsByMasterLease, pendingExpenseLeaseIds] = await Promise.all([
      this.countReadingsByMasterLease(masterLeases.map((ml) => ml.id)),
      this.findPendingExpenseLeaseIds(masterLeases.map((ml) => ml.id)),
    ]);

    const today = dayjs.utc(businessDateStart()).startOf('day');
    const items = masterLeases.map((masterLease) => {
      // 同公寓各只有一块水/电总表（唯一索引），按类型各取其一；
      // 最新读数限本合同归属（同表计换合同后各合同看各自的链）
      const byMeter = (type: MeterType) => {
        const meter = meters.find(
          (m) => m?.apartmentId === masterLease.apartmentId && m?.type === type,
        );
        const history = meter ? readingsByMeter.get(meter.id) : undefined;
        return {
          readings: history,
          latest:
            history?.find(
              (reading) => reading.masterLeaseId === masterLease.id,
            ) ?? null,
        };
      };
      const waterByMeter = byMeter(MeterType.WATER);
      const powerByMeter = byMeter(MeterType.POWER);
      const nextBillingDate = masterLease.nextBillingDate ?? null;
      const readingsReady =
        !!nextBillingDate &&
        this.isMasterReadyForBillingDate(
          masterLease,
          nextBillingDate,
          waterByMeter.readings,
          powerByMeter.readings,
        );
      const missingInitial =
        !dayjs.utc(masterLease.startDate).isAfter(today, 'day') &&
        (countsByMasterLease.get(masterLease.id) ?? 0) === 0;
      return {
        masterLeaseId: masterLease.id,
        apartmentId: masterLease.apartmentId,
        apartmentName: masterLease.apartment?.name ?? '未知公寓',
        landlordName: masterLease.landlord?.name ?? '未知房东',
        lastWaterMonth: waterByMeter.latest
          ? monthKeyOf(waterByMeter.latest.month)
          : null,
        lastWaterRecordedAt: waterByMeter.latest?.createdAt ?? null,
        lastWaterValue: waterByMeter.latest?.value ?? null,
        lastPowerMonth: powerByMeter.latest
          ? monthKeyOf(powerByMeter.latest.month)
          : null,
        lastPowerRecordedAt: powerByMeter.latest?.createdAt ?? null,
        lastPowerValue: powerByMeter.latest?.value ?? null,
        nextBillingDate,
        readingStatus: resolveReadingTaskStatus({
          missingInitial,
          overdue: pendingExpenseLeaseIds.has(masterLease.id),
          ready: readingsReady,
        }),
      };
    });

    items.sort((a, b) => {
      const byStatus =
        readingTaskStatusRank(a.readingStatus) -
        readingTaskStatusRank(b.readingStatus);
      if (byStatus !== 0) return byStatus;
      // 同状态按出账日升序（无出账日排最后），其余保持原顺序
      if (a.nextBillingDate && b.nextBillingDate)
        return dayjs.utc(a.nextBillingDate).diff(dayjs.utc(b.nextBillingDate));
      return a.nextBillingDate ? -1 : b.nextBillingDate ? 1 : 0;
    });
    return { items, total: items.length };
  }

  /** 统计归属各拿房合同的读数条数（批量）：条数为 0 即缺初始读数 */
  private async countReadingsByMasterLease(
    masterLeaseIds: string[],
  ): Promise<Map<string, number>> {
    if (masterLeaseIds.length === 0) return new Map();
    const rows = await this.meterReadings()
      .createQueryBuilder('reading')
      .select('reading.masterLeaseId', 'masterLeaseId')
      .addSelect('COUNT(*)', 'count')
      .where('reading.masterLeaseId IN (:...masterLeaseIds)', {
        masterLeaseIds,
      })
      .groupBy('reading.masterLeaseId')
      .getRawMany<{ masterLeaseId: string; count: string }>();
    return new Map(rows.map((row) => [row.masterLeaseId, Number(row.count)]));
  }

  /** 存在待抄表应付（出账时总表读数不齐）的拿房合同集合 */
  private async findPendingExpenseLeaseIds(
    masterLeaseIds: string[],
  ): Promise<Set<string>> {
    const pending = await this.expenses().find({
      where: {
        masterLeaseId: In(masterLeaseIds),
        status: ExpenseStatus.PENDING,
      },
      select: { id: true, masterLeaseId: true },
    });
    return new Set(
      pending
        .map((expense) => expense.masterLeaseId)
        .filter((id): id is string => !!id),
    );
  }
}
