import { BadRequestException } from '@nestjs/common';
import { rentDay, rentalMonthIndex, rentMonthStart } from '../../bills';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import type { Lease } from '../../leases/entities/lease.entity';
import type { SettleCheckoutDto } from '../dto/settle-checkout.dto';

/**
 * 校验日租独立定价与转换区间；显式起点避免隐式重算历史月份。
 * 纯校验函数：不访问数据库，缺省起始日会回写到传入 DTO。
 */
export function validateRentSettlement(
  lease: Lease,
  dto: Pick<
    SettleCheckoutDto,
    'rentSettlementMode' | 'dailyRent' | 'dailyRentStartDate'
  >,
  terminateDate: Date,
): void {
  if (rentDay(terminateDate).isBefore(rentDay(lease.startDate))) {
    throw new BadRequestException('退租日不能早于起租日');
  }
  if (
    (dto.rentSettlementMode ?? RentSettlementMode.MONTHLY) ===
    RentSettlementMode.MONTHLY
  ) {
    if (dto.dailyRent != null || dto.dailyRentStartDate != null) {
      throw new BadRequestException('按月结算不能填写日租金或转换日期');
    }
    return;
  }
  if (!Number.isFinite(dto.dailyRent) || dto.dailyRent! <= 0) {
    throw new BadRequestException('转日租必须填写独立日租金');
  }
  // 转日租起始日缺省时按租约推导：最后一个完整租赁月的起始日，超出整月的天数按日租计费
  if (!dto.dailyRentStartDate) {
    dto.dailyRentStartDate = rentMonthStart(
      lease.startDate,
      rentalMonthIndex(lease.startDate, terminateDate),
    ).format('YYYY-MM-DD');
  }
  const start = rentDay(dto.dailyRentStartDate);
  const index = rentalMonthIndex(lease.startDate, dto.dailyRentStartDate);
  if (
    !start.isValid() ||
    index < 0 ||
    start.isAfter(rentDay(terminateDate)) ||
    !start.isSame(rentMonthStart(lease.startDate, index))
  ) {
    throw new BadRequestException(
      '转日租起始日须为起租日或后续租赁月起始日，且不能晚于退租日',
    );
  }
}
