import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { businessToday, startOfDay } from '../../../common/utils/date.util';
import { LeaseCharge } from '../entities/lease-charge.entity';
import {
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import { isNetworkFee } from '../../leases/entities/network-fee';
import {
  rentalMonthIndex,
  rentMonthStart,
} from '../../leases/entities/rental-month';
@Injectable()
export class LeaseChargeAgreementsService {
  /** 已核对的服务快照随新增租约落地，保留覆盖日和下一期，不触发出账。 */
  async importAgreements(
    manager: EntityManager,
    leaseId: string,
    agreements: Array<
      Pick<
        LeaseCharge,
        | 'name'
        | 'monthlyAmount'
        | 'startDate'
        | 'stopDate'
        | 'prepaidThrough'
        | 'nextMonth'
      > & { note?: string | null }
    >,
  ) {
    await manager
      .getRepository(LeaseCharge)
      .save(agreements.map((row) => ({ ...row, leaseId })));
  }

  async advance(manager: EntityManager, id: string, nextMonth: number) {
    await manager.getRepository(LeaseCharge).update(id, { nextMonth });
  }
  /** 迁入的网费由上层事务与租约一起提交，按原台账的覆盖期接续出账。 */
  async importNetworkFee(
    manager: EntityManager,
    lease: Lease,
    monthlyAmount: number,
    prepaidThrough: string | null,
    existing?: LeaseCharge | null,
    stopDate?: string | null,
  ) {
    const repo = manager.getRepository(LeaseCharge);
    if (existing) {
      if (monthlyAmount === existing.monthlyAmount) return false;
      if (monthlyAmount > 0) await repo.update(existing.id, { monthlyAmount });
      else await repo.update(existing.id, { stopDate: businessToday() });
    } else {
      if (monthlyAmount <= 0) return false;
      await repo.save({
        leaseId: lease.id,
        name: '网费',
        monthlyAmount,
        startDate: startOfDay(lease.startDate).format('YYYY-MM-DD'),
        prepaidThrough,
        stopDate,
        nextMonth: 0,
      });
    }
    return true;
  }

  /** 保存实际开通日，供出账时筛选首个完整租金账期。 */
  async create(
    manager: EntityManager,
    lease: Lease,
    dto: Pick<LeaseCharge, 'name' | 'monthlyAmount' | 'startDate'> & {
      note?: string;
    },
  ) {
    const leaseId = lease.id;
    const name = isNetworkFee(dto.name) ? '网费' : dto.name.trim();
    if (!name) throw new BadRequestException('请输入费用名称');
    this.assertServiceDate(lease, dto.startDate);
    const matchesName = (fee: { name: string }) =>
      (isNetworkFee(fee.name) ? '网费' : fee.name.trim()) === name;
    if (lease.fees.some(matchesName))
      throw new BadRequestException('合同条款已包含此费用');
    let prepaidThrough: string | null = null;
    let nextMonth = rentalMonthIndex(lease.startDate, dto.startDate);
    const history = await manager
      .getRepository(LeaseCharge)
      .findBy({ leaseId });
    for (const previous of history.filter(matchesName)) {
      if (
        previous.prepaidThrough &&
        (!prepaidThrough || previous.prepaidThrough > prepaidThrough)
      )
        prepaidThrough = previous.prepaidThrough;
      if (previous.stopDate && previous.stopDate < previous.startDate) continue;
      if (!previous.stopDate || previous.stopDate >= dto.startDate)
        throw new BadRequestException('该服务已有重叠的开通期间');
      // 停用所在租赁月已由上一段服务覆盖，同月恢复时从下月继续收费。
      if (
        previous.prepaidThrough &&
        previous.stopDate <= previous.prepaidThrough
      )
        continue;
      nextMonth = Math.max(
        nextMonth,
        previous.nextMonth,
        rentalMonthIndex(lease.startDate, previous.stopDate) + 1,
      );
    }
    const charge = await manager.getRepository(LeaseCharge).save({
      leaseId,
      name,
      monthlyAmount: dto.monthlyAmount,
      startDate: dto.startDate,
      stopDate: null,
      nextMonth,
      prepaidThrough,
      note: dto.note?.trim() ?? null,
    });
    return charge;
  }

  /** 停用当月收整月，已收费用不退；停止以后的自动出账。 */
  async stop(manager: EntityManager, lease: Lease, id: string, date: string) {
    const leaseId = lease.id;
    const charge = await manager
      .getRepository(LeaseCharge)
      .findOneBy({ id, leaseId });
    if (charge?.stopDate === date) return charge;
    if (!charge || (charge.stopDate && charge.stopDate <= businessToday()))
      throw new BadRequestException('服务不存在或已停用');
    if (charge.stopDate && date > charge.stopDate)
      throw new BadRequestException('如需延长使用，请从原停用日之后重新开通');
    if (date < charge.startDate) {
      if (date !== businessToday() || charge.startDate <= businessToday())
        throw new BadRequestException('停用日不能早于开通日');
    } else {
      this.assertServiceDate(lease, date);
    }
    const cycleMonths = CYCLE_MONTHS[lease.rentCycle];
    const stopCycle = Math.floor(
      rentalMonthIndex(lease.startDate, date) / cycleMonths,
    );
    if (
      date >= charge.startDate &&
      (stopCycle + 1) * cycleMonths < charge.nextMonth
    )
      throw new BadRequestException('停用账期之后已有账单，请核对最后使用日期');
    charge.stopDate = date;
    await manager.getRepository(LeaseCharge).save(charge);
    return charge;
  }

  /** 月费变更只应用于尚未出账的月份，历史账单保持原金额。 */
  async changePrice(
    manager: EntityManager,
    leaseId: string,
    id: string,
    monthlyAmount: number,
  ) {
    const charge = await manager
      .getRepository(LeaseCharge)
      .findOneBy({ id, leaseId });
    if (!charge || (charge.stopDate && charge.stopDate <= businessToday()))
      throw new NotFoundException('未找到使用中的服务');
    charge.monthlyAmount = monthlyAmount;
    return manager.getRepository(LeaseCharge).save(charge);
  }

  /** 交接时保留服务标识，按新租期重新定位游标。 */
  async transfer(manager: EntityManager, oldLeaseId: string, lease: Lease) {
    const repo = manager.getRepository(LeaseCharge);
    const charges = await repo.findBy({ leaseId: oldLeaseId });
    if (!charges.length) return;
    const old = await manager.findOneByOrFail(Lease, { id: oldLeaseId });
    const newStart = startOfDay(lease.startDate);
    for (const charge of charges) {
      if (
        charge.stopDate &&
        (charge.stopDate < charge.startDate ||
          startOfDay(charge.stopDate).isBefore(newStart))
      )
        continue;
      // 提前出具且已结算的服务费可覆盖交接日之后，换房时带入其截止日。
      const coveredEnd = rentMonthStart(old.startDate, charge.nextMonth)
        .subtract(1, 'day')
        .format('YYYY-MM-DD');
      const prepaidThrough =
        coveredEnd >= charge.startDate &&
        (!charge.prepaidThrough || coveredEnd > charge.prepaidThrough)
          ? coveredEnd
          : charge.prepaidThrough;
      await repo.update(charge.id, {
        leaseId: lease.id,
        prepaidThrough,
        nextMonth: Math.max(
          0,
          rentalMonthIndex(lease.startDate, charge.startDate),
        ),
      });
    }
  }
  private assertServiceDate(lease: Lease, date: string) {
    const day = startOfDay(date);
    if (
      day.isBefore(startOfDay(lease.startDate)) ||
      (lease.status !== LeaseStatus.EXPIRED &&
        lease.endDate &&
        day.isAfter(startOfDay(lease.endDate)))
    )
      throw new BadRequestException('服务日期须在租期内');
  }
}
