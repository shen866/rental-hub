import { MeterTransitionDto } from '../../bills';
import { saveMeterReading } from '../../bills';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, In } from 'typeorm';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { MasterLeaseQueryService } from '../../master-leases';
import { ExpenseCategory } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';

dayjs.extend(utc);

/** 总表抄表入参（同日期水电各一条） */
export type RecordMasterMeterReadingInput = {
  readingDate: string;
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

    const readingDate = dayjs.utc(input.readingDate).startOf('day').toDate();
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
      readingDate,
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
}
