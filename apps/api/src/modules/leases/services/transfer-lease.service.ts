import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessToday, startOfDay } from '../../../common/utils/date.util';
import { LeaseCheckoutService } from '../../checkouts';
import { TransferLeaseDto } from '../dto/transfer-lease.dto';
import { RenewLeaseService } from './renew-lease.service';
import { Room } from '../../apartments/entities/room.entity';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../../master-leases/entities/master-lease.entity';

@Injectable()
export class TransferLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly checkout: LeaseCheckoutService,
    private readonly renew: RenewLeaseService,
  ) {}

  /** 原单元现场结算与换房租约创建共用事务，押金内部结转而非退付。 */
  async execute(leaseId: string, dto: TransferLeaseDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      // 统一按上游合同→旧租约加锁，避免换房与合同编辑/续租形成反向锁序。
      const targetRoom = await manager.getRepository(Room).findOne({
        where: { id: dto.targetRoomId },
        relations: { apartment: true },
      });
      if (!targetRoom) throw new NotFoundException('目标房间不存在');
      const masterLeaseId = targetRoom.apartment?.currentMasterLeaseId;
      if (!masterLeaseId) {
        throw new BadRequestException('目标公寓无生效拿房合同，不能换房');
      }
      const masterLease = await manager.getRepository(MasterLease).findOne({
        where: { id: masterLeaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !masterLease ||
        !EFFECTIVE_MASTER_LEASE_STATUSES.includes(masterLease.status) ||
        masterLease.isTerminating
      ) {
        throw new BadRequestException('目标上游拿房合同已失效，不能换房');
      }
      const checkout = await this.checkout.terminateLease(
        leaseId,
        { ...dto, deferDepositRefund: true },
        operatorId,
        manager,
      );
      const renewal = await this.renew.execute(
        leaseId,
        {
          ...dto,
          startDate: startOfDay(dto.terminateDate ?? businessToday())
            .add(1, 'day')
            .format('YYYY-MM-DD'),
          endDate: dto.newEndDate,
          targetRoomId: dto.targetRoomId,
        },
        operatorId,
        manager,
      );
      return { checkout, renewal };
    });
  }
}
