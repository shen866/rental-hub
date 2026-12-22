import { addMoney, roundMoney } from '../../../common/utils/money.util';
import { lockTransferLease } from '../../leases';
import { settlementCashPermissions } from '../../identity/permissions.constants';
import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { Lease, leaseDepositOn } from '../../leases/entities/lease.entity';
import { LeaseChargesService } from '../../bills';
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
} from './transfer-lease.dto';
import { SignTransferLeaseService } from './sign-transfer-lease.service';
import { Room } from '../../apartments/entities/room.entity';
import { lockRentableMasterLease } from '../../master-leases';

@Injectable()
export class TransferLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly checkout: LeaseCheckoutService,
    private readonly renew: SignTransferLeaseService,
    private readonly charges: LeaseChargesService,
  ) {}

  /** 只在约定日到达后，按原房计租末日试算收退。 */
  async preview(leaseId: string, dto: TransferSettlementPreviewDto) {
    const lease = await this.dataSource
      .getRepository(Lease)
      .findOneBy({ id: leaseId });
    if (!lease) throw new NotFoundException('原租约不存在');
    this.assertDuePlan(lease, dto.handoverDate);
    const quote = await this.checkout.previewTransfer(
      leaseId,
      startOfDay(dto.handoverDate).subtract(1, 'day').format('YYYY-MM-DD'),
      {
        ...dto,
        roomDepositAmount:
          dto.roomDepositAmount ?? leaseDepositOn(lease, dto.handoverDate),
        extraFees: transferSettlementFees(dto),
      },
    );
    if (!dto.collectFirst) return quote;
    if (!dto.rentAmount || !dto.fees)
      throw new BadRequestException('请确认新房首期租金及费用');
    const start = startOfDay(dto.handoverDate);
    const days = start.add(1, 'month').diff(start, 'day');
    const covered = dto.newEndDate
      ? Math.min(days, startOfDay(dto.newEndDate).diff(start, 'day') + 1)
      : days;
    if (covered <= 1) throw new BadRequestException('新房到期日须晚于交接日');
    const firstAmount = addMoney(
      roundMoney((dto.rentAmount * covered) / days),
      ...dto.fees.map((f) => f.amount),
    );
    return {
      ...quote,
      firstAmount,
      netAmount: addMoney(quote.netAmount, firstAmount),
    };
  }

  /** 换房共用事务：房租押金结转，钥匙押金单独结算。 */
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
      await lockRentableMasterLease(manager, masterLeaseId);
      const oldLease = await lockTransferLease(manager, leaseId);
      this.assertDuePlan(oldLease, dto.handoverDate);
      if (oldLease.plannedTransferRoomId !== dto.targetRoomId)
        throw new BadRequestException('计划换入的房间已变化，请重新核对');
      const handoverOn = dto.handoverDate;
      if (dto.rentSettlementMode === RentSettlementMode.DAILY)
        throw new BadRequestException('换房按原账期实际入住天数折算');
      let renewal:
        | Awaited<ReturnType<SignTransferLeaseService['signTransferLease']>>
        | undefined;
      const sign = async () => {
        renewal = await this.renew.signTransferLease(
          leaseId,
          {
            ...dto,
            startDate: handoverOn,
            endDate: dto.newEndDate,
            targetRoomId: dto.targetRoomId,
          },
          operatorId,
          manager,
        );
        await this.charges.transfer(leaseId, renewal.leaseId, manager);
        return renewal.leaseId;
      };
      const checkout = await this.checkout.terminateInTransaction(
        leaseId,
        {
          ...dto,
          terminationReason: TerminationReason.MUTUAL,
          extraFees: transferSettlementFees(dto),
          terminateDate: startOfDay(handoverOn)
            .subtract(1, 'day')
            .format('YYYY-MM-DD'),
          moveOutOn: handoverOn,
          transferRoomDeposit:
            dto.roomDepositAmount ?? leaseDepositOn(oldLease, handoverOn),
          ...cashPermissions,
          signForCollection: dto.collectFirst ? sign : undefined,
        },
        operatorId,
        manager,
      );
      if (checkout instanceof ManualSettlementRequiredException)
        return checkout;
      if (!renewal) await sign();
      return { checkout, renewal: renewal! };
    });
    if (result instanceof ManualSettlementRequiredException) throw result;
    return result;
  }

  /** 预约仅用于预留房源，逾期和跨日重试均按实际办理日重新试算。 */
  private assertDuePlan(lease: Lease, handoverDate: string) {
    const today = businessToday();
    if (!lease.plannedTransferDate)
      throw new BadRequestException('请先核对已登记的换房计划');
    if (lease.plannedTransferDate > today)
      throw new BadRequestException('尚未到约定换房日，不能办理换房结算');
    if (handoverDate !== today)
      throw new BadRequestException('请按实际交接日重新核对换房结算');
    if (
      lease.endDate &&
      startOfDay(lease.endDate).isBefore(startOfDay(handoverDate), 'day')
    )
      throw new BadRequestException('换房日不能晚于原租约到期日');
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
