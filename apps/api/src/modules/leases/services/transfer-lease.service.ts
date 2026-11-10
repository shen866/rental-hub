import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessToday, startOfDay } from '../../../common/utils/date.util';
import { LeaseCheckoutService } from '../../checkouts';
import { TransferLeaseDto } from '../dto/transfer-lease.dto';
import { RenewLeaseService } from './renew-lease.service';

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
