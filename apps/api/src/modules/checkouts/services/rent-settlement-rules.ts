import { BadRequestException } from '@nestjs/common';
import { rentDay } from '../../bills';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import type { Lease } from '../../leases/entities/lease.entity';
import type { SettleCheckoutDto } from '../dto/settle-checkout.dto';

/** 校验退租日期与本周期日租定价。 */
export function validateRentSettlement(
  lease: Lease,
  dto: Pick<SettleCheckoutDto, 'rentSettlementMode' | 'dailyRent'>,
  terminateDate: Date,
): void {
  if (rentDay(terminateDate).isBefore(rentDay(lease.startDate))) {
    throw new BadRequestException('退租日不能早于起租日');
  }
  if (
    (dto.rentSettlementMode ?? RentSettlementMode.MONTHLY) ===
    RentSettlementMode.MONTHLY
  ) {
    if (dto.dailyRent != null) {
      throw new BadRequestException('按月结算不能填写日租金');
    }
    return;
  }
  if (!Number.isFinite(dto.dailyRent) || dto.dailyRent! <= 0) {
    throw new BadRequestException('转日租必须填写独立日租金');
  }
}
