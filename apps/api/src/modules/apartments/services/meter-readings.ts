import {
  type Meter,
  type MeterType,
  type MeterScope,
} from '../entities/meter.entity';
import { paginate } from '../../../common/utils/paginate';
import {
  IsNull,
  LessThan,
  EntityManager,
  LessThanOrEqual,
  MoreThanOrEqual,
  Between,
  type FindOptionsWhere,
} from 'typeorm';
import { MeterReading } from '../entities/meter-reading.entity';
import {
  dateKeyOf,
  monthOf,
  parseMonthKey,
} from '../../../common/utils/date.util';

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
  manager: ReadingSource,
  meterId: string,
  month: Date,
  tenancy: ReadingTenancy,
): Promise<MeterReading | null> => {
  return manager.getRepository(MeterReading).findOne({
    where: tenancyWhere(meterId, month, tenancy),
    order: { createdAt: 'DESC' },
  });
};

/** 查找归属域在指定月份之前最近的一条读数（尾期结算起算用） */
export const findTenancyReadingBeforeMonth = async (
  manager: ReadingSource,
  meterId: string,
  month: Date,
  tenancy: ReadingTenancy,
): Promise<MeterReading | null> => {
  return manager.getRepository(MeterReading).findOne({
    where: {
      ...tenancyWhere(meterId, month, tenancy),
      month: LessThan(monthOf(month)),
    },
    order: { month: 'DESC', createdAt: 'DESC' },
  });
};

type ReadingSource = Pick<EntityManager, 'getRepository'>;
/** 抄表查询条件 */
export type MeterReadingFilters = {
  leaseId?: string;
  roomId?: string;
  apartmentId?: string;
  masterLeaseId?: string;
  meterType?: MeterType;
  meterScope?: MeterScope;
  startMonth?: string;
  endMonth?: string;
};

export function meterReadingPage(
  manager: ReadingSource,
  filters: MeterReadingFilters,
  page?: number,
  pageSize?: number,
) {
  const meterWhere: FindOptionsWhere<Meter> = {
    ...(filters.roomId ? { roomId: filters.roomId } : {}),
    ...(filters.meterType ? { type: filters.meterType } : {}),
    ...(filters.meterScope ? { scope: filters.meterScope } : {}),
  };
  const where: FindOptionsWhere<MeterReading> = {
    ...(filters.leaseId ? { leaseId: filters.leaseId } : {}),
    ...(filters.masterLeaseId ? { masterLeaseId: filters.masterLeaseId } : {}),
    ...(Object.keys(meterWhere).length ? { meter: meterWhere } : {}),
  };
  if (filters.startMonth && filters.endMonth)
    where.month = Between(
      parseMonthKey(filters.startMonth),
      parseMonthKey(filters.endMonth),
    );
  else if (filters.startMonth)
    where.month = MoreThanOrEqual(parseMonthKey(filters.startMonth));
  else if (filters.endMonth)
    where.month = LessThanOrEqual(parseMonthKey(filters.endMonth));
  return paginate(
    manager.getRepository(MeterReading),
    {
      where: filters.apartmentId
        ? [
            {
              ...where,
              meter: {
                ...meterWhere,
                room: { apartmentId: filters.apartmentId },
              },
            },
            {
              ...where,
              meter: { ...meterWhere, apartmentId: filters.apartmentId },
            },
          ]
        : where,
      relations: {
        meter: { room: { apartment: true }, apartment: true },
        lease: true,
      },
      order: { month: 'DESC', createdAt: 'DESC', id: 'DESC' },
    },
    page,
    pageSize,
  );
}
export function latestLeaseReading(
  manager: EntityManager,
  meterId: string,
  leaseId: string,
  finalMonth: Date,
) {
  return manager.getRepository(MeterReading).findOne({
    where: {
      meterId,
      leaseId,
      month: LessThanOrEqual(finalMonth),
    },
    order: { month: 'DESC', createdAt: 'DESC' },
  });
}
/** 物理表衔接量跨租约延续，按表计取前次读数。 */
export function previousPhysicalReading(
  manager: EntityManager,
  meterId: string,
  finalMonth: Date,
) {
  return manager.getRepository(MeterReading).findOne({
    where: { meterId, month: LessThan(finalMonth) },
    order: { month: 'DESC', createdAt: 'DESC' },
  });
}
export function readingWithMeter(manager: ReadingSource, id: string) {
  return manager
    .getRepository(MeterReading)
    .findOne({ where: { id }, relations: { meter: true } });
}

/** 入住前只有水电两条初始记录，任何删除、更正或衔接都表示已发生后续业务。 */
export async function onlyInitialReadings(
  manager: EntityManager,
  leaseId: string,
  startDate: Date,
) {
  const readings = await manager.find(MeterReading, {
    where: { leaseId },
    withDeleted: true,
  });
  const firstMonth = dateKeyOf(monthOf(startDate));
  return (
    readings.length === 2 &&
    readings.every(
      (r) =>
        !r.deletedAt &&
        !r.correctedAt &&
        !r.transition &&
        dateKeyOf(r.month) === firstMonth,
    )
  );
}
