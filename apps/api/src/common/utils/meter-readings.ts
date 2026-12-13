import { IsNull, LessThan, Repository } from 'typeorm';
import { MeterReading } from '../../modules/apartments/entities/meter-reading.entity';
import { monthOf } from './date.util';

export type UtilityReadings = {
  previousWater: MeterReading | null;
  currentWater: MeterReading | null;
  previousPower: MeterReading | null;
  currentPower: MeterReading | null;
};

/** 读数归属域（分表按租约、总表按拿房合同），「每月一条」的唯一范围 */
export type ReadingTenancy = {
  leaseId?: string | null;
  masterLeaseId?: string | null;
};

const tenancyWhere = (
  meterId: string,
  month: Date,
  tenancy: ReadingTenancy,
) => ({
  meterId,
  month: monthOf(month),
  leaseId: tenancy.leaseId ?? IsNull(),
  masterLeaseId: tenancy.masterLeaseId ?? IsNull(),
});

/** 查找归属域在某月的读数（每月至多一条，异常多条时取最近录入的一条） */
export const findTenancyReadingAtMonth = async (
  repo: Repository<MeterReading>,
  meterId: string,
  month: Date,
  tenancy: ReadingTenancy,
): Promise<MeterReading | null> => {
  return repo.findOne({
    where: tenancyWhere(meterId, month, tenancy),
    order: { createdAt: 'DESC' },
  });
};

/** 查找归属域在指定月份之前最近的一条读数（尾期结算起算用） */
export const findTenancyReadingBeforeMonth = async (
  repo: Repository<MeterReading>,
  meterId: string,
  month: Date,
  tenancy: ReadingTenancy,
): Promise<MeterReading | null> => {
  return repo.findOne({
    where: {
      ...tenancyWhere(meterId, month, tenancy),
      month: LessThan(monthOf(month)),
    },
    order: { month: 'DESC', createdAt: 'DESC' },
  });
};
