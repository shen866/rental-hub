import { settlementCashPermissions } from '../../identity/permissions.constants';
import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { Lease } from '../entities/lease.entity';
import {
  LeaseChargesService,
  rentalMonthIndex,
  rentMonthStart,
} from '../../bills';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessToday, startOfDay } from '../../../common/utils/date.util';
import { LeaseCheckoutService, TerminationReason } from '../../checkouts';
import {
  TransferLeaseDto,
  TransferSettlementPreviewDto,
} from '../dto/transfer-lease.dto';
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
    private readonly charges: LeaseChargesService,
  ) {}

  preview(leaseId: string, dto: TransferSettlementPreviewDto) {
    return this.checkout.previewTransfer(
      leaseId,
      dto.terminateDate ?? businessToday(),
      {
        ...dto,
        extraFees: transferSettlementFees(dto),
      },
    );
  }

  /** 周期末换房共用事务：房租押金结转，钥匙押金单独结算。 */
  async execute(
    leaseId: string,
    dto: TransferLeaseDto,
    operatorId: string,
    cashPermissions = settlementCashPermissions(),
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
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
      const oldLease = await manager.getRepository(Lease).findOne({
        where: { id: leaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!oldLease) throw new NotFoundException('原租约不存在');
      if (oldLease.roomId === dto.targetRoomId)
        throw new BadRequestException('新房间必须与旧房间不同');
      const transferDate = startOfDay(dto.terminateDate ?? businessToday());
      const month = rentalMonthIndex(oldLease.startDate, transferDate.toDate());
      const periodEnd = rentMonthStart(oldLease.startDate, month + 1).subtract(
        1,
        'day',
      );
      if (!transferDate.isSame(periodEnd, 'day'))
        throw new BadRequestException(
          '仅支持在租赁周期结束日换房，新房从次日起租',
        );
      if (dto.rentSettlementMode === RentSettlementMode.DAILY)
        throw new BadRequestException('周期末换房按月结算，不支持转日租');
      const checkout = await this.checkout.terminateInTransaction(
        leaseId,
        {
          ...dto,
          terminationReason: TerminationReason.MUTUAL,
          extraFees: transferSettlementFees(dto),
          transferRoomDeposit: dto.roomDepositAmount ?? oldLease.depositAmount,
          ...cashPermissions,
        },
        operatorId,
        manager,
      );
      if (checkout instanceof ManualSettlementRequiredException)
        return checkout;
      const renewal = await this.renew.signTransferLease(
        leaseId,
        {
          ...dto,
          startDate: transferDate.add(1, 'day').format('YYYY-MM-DD'),
          endDate: dto.newEndDate,
          targetRoomId: dto.targetRoomId,
        },
        operatorId,
        manager,
      );
      await this.charges.transfer(leaseId, renewal.leaseId, manager);
      return { checkout, renewal };
    });
    if (result instanceof ManualSettlementRequiredException) throw result;
    return result;
  }
}

function transferSettlementFees({
  transferFeeAmount,
  extraFees = [],
}: Pick<TransferLeaseDto, 'extraFees' | 'transferFeeAmount'>) {
  return transferFeeAmount
    ? [...extraFees, { name: '换房费', amount: transferFeeAmount }]
    : extraFees;
}
