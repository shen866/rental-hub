import { datedTermOn } from '../../../common/utils/dated-rates';
import {
  businessToday,
  startOfDay,
  dateKeyOf,
} from '../../../common/utils/date.util';
import {
  rentChangesForVersion,
  canSettleLease,
  monthlyLeaseAmount,
  leaseRentOn,
} from '../entities/lease.entity';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { LeasesService } from './leases.service';
dayjs.extend(utc);
export async function findManagedLease(
  leaseId: string,
  manager: EntityManager,
) {
  const lease = await manager.getRepository(Lease).findOneBy({ id: leaseId });
  if (!lease) throw new NotFoundException('租约不存在');
  if (!isImportedLeaseManaged(lease.importHandover))
    throw new BadRequestException('该租约尚未完成数据迁移');
  return lease;
}

@Injectable()
export class RenewLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leasesService: LeasesService,
  ) {}
  /** 按实际合同和拿房期限给出续租日期范围，月租与提交时使用相同的折算规则。 */
  async preview(leaseId: string) {
    const lease = await this.leasesService.getById(leaseId);
    if (
      !lease.endDate ||
      lease.hasExpired ||
      lease.status !== LeaseStatus.ACTIVE ||
      !canSettleLease(lease)
    )
      throw new BadRequestException('仅未过期的固定租约可以续租');
    if (lease.plannedTransferDate)
      throw new BadRequestException('请先取消换房预约再续租');
    const today = businessToday();
    const end = startOfDay(lease.endDate);
    const minimumEndDate = end.add(1, 'day').format('YYYY-MM-DD');
    const master = await this.leasesService.assertWithinMasterLease(
      lease.room,
      dateKeyOf(lease.startDate) > today ? lease.startDate : today,
      null,
    );
    const maximumEndDate = dateKeyOf(master.endDate);
    if (maximumEndDate < minimumEndDate)
      throw new BadRequestException('拿房合同期限不足，请先续签拿房合同');
    const suggested = end.add(1, 'year').format('YYYY-MM-DD');
    return {
      currentEndDate: dateKeyOf(lease.endDate),
      minimumEndDate,
      maximumEndDate,
      suggestedEndDate: suggested > maximumEndDate ? maximumEndDate : suggested,
      monthlyRent: monthlyLeaseAmount(lease, today, leaseRentOn(lease, today)),
      checkoutDate: lease.checkoutPlan?.terminateDate,
    };
  }

  /** 延长同一份合同并保留条款变更记录。 */
  async execute(leaseId: string, dto: RenewLeaseDto, operatorId: string) {
    const lease = await findManagedLease(leaseId, this.dataSource.manager);
    if (lease.status !== LeaseStatus.ACTIVE || !!lease.legacyStage)
      throw new BadRequestException('仅未解约的合同可以续约');
    const previousEnd = lease.endDate ?? new Date();
    if (!dayjs.utc(dto.endDate).isAfter(dayjs.utc(previousEnd), 'day'))
      throw new BadRequestException('续约结束日必须晚于原结束日');
    if (
      dto.roomDepositAmount !== undefined &&
      dto.roomDepositAmount !==
        datedTermOn(
          businessToday(),
          'depositAmount',
          lease.depositAmount,
          rentChangesForVersion(lease),
        )
    )
      throw new BadRequestException(
        '原合同续约保留原押金，请通过押金业务办理差额',
      );
    await this.leasesService.applyRenewal(lease.id, dto, operatorId);
    return { leaseId: lease.id, carried: [] };
  }
}
