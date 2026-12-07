import { datedTermOn } from '../../../common/utils/dated-rates';
import { businessToday } from '../../../common/utils/date.util';
import { rentChangesForVersion } from '../entities/lease.entity';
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
    await this.leasesService.applyRenewal(
      lease.id,
      {
        endDate: dto.endDate,
        rentCycle: dto.rentCycle,
        paymentDay: dto.paymentDay,
        rentAmount: dto.rentAmount,
        fees: dto.fees,
        waterUnitPrice: dto.waterUnitPrice,
        powerUnitPrice: dto.powerUnitPrice,
        autoRenew: dto.autoRenew,
      },
      operatorId,
    );
    return { leaseId: lease.id, carried: [] };
  }
}
