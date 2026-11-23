import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { paginate } from '../../../common/utils/paginate';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { Bill } from '../../bills/entities/bill.entity';
import { Checkout } from '../entities/checkout.entity';
import { ListCheckoutsQueryDto } from '../dto/list-checkouts-query.dto';
import { Settlement } from '../entities/settlement.entity';
import { assertCheckoutView, CheckoutAccess } from './checkout-access';

/** 验收单查询（双侧共用）：列表附带结算快照与结算账单收付状态，详情附带最新结算单 */
@Injectable()
export class CheckoutQueryService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * 验收单列表（可按状态筛选，双侧共用）。
   * 每项附带结算单快照与结算账单收付状态，供列表直接展示「待补收 / 待退付 / 已结清」。
   */
  async list(
    { status, page, pageSize, leaseId, masterLeaseId }: ListCheckoutsQueryDto,
    access: CheckoutAccess,
  ): Promise<
    PaginatedResult<
      Checkout & {
        /** 结算单快照（最新一张） */
        settlement: Settlement | null;
        /** 结算账单：收付状态载体（待补收 / 待退付 / 已结清） */
        settlementBills: Bill[];
      }
    >
  > {
    if (
      (!access.leaseView && !access.masterLeaseView) ||
      (leaseId && !access.leaseView) ||
      (masterLeaseId && !access.masterLeaseView)
    ) {
      throw new ForbiddenException('缺少验收单查看权限');
    }
    const sideWhere =
      access.leaseView && access.masterLeaseView
        ? {}
        : access.leaseView
          ? { leaseId: Not(IsNull()) }
          : { masterLeaseId: Not(IsNull()) };
    const result = await paginate(
      this.dataSource.getRepository(Checkout),
      {
        where: {
          ...sideWhere,
          ...(status ? { status } : {}),
          ...(leaseId ? { leaseId } : {}),
          ...(masterLeaseId ? { masterLeaseId } : {}),
        },
        relations: {
          lease: { room: { apartment: true }, tenant: true },
          masterLease: { apartment: true, landlord: true },
        },
        order: { createdAt: 'DESC' },
      },
      page,
      pageSize,
    );
    const checkouts = result.items;
    if (checkouts.length === 0) return { ...result, items: [] };

    const checkoutIds = checkouts.map((checkout) => checkout.id);
    const settlements = await this.dataSource
      .getRepository(Settlement)
      .createQueryBuilder('settlement')
      .where('settlement."checkoutId" IN (:...checkoutIds)', { checkoutIds })
      .orderBy('settlement."createdAt"', 'DESC')
      .getMany();
    const settlementByCheckout = new Map<string, Settlement>();
    for (const settlement of settlements) {
      if (!settlementByCheckout.has(settlement.checkoutId))
        settlementByCheckout.set(settlement.checkoutId, settlement);
    }

    const billIds = checkouts.flatMap(
      (checkout) => checkout.settlementBillIds ?? [],
    );
    const bills = billIds.length
      ? await this.dataSource
          .getRepository(Bill)
          .find({ where: { id: In(billIds) } })
      : [];
    const billById = new Map(bills.map((bill) => [bill.id, bill]));

    return {
      ...result,
      items: checkouts.map((checkout) => ({
        ...checkout,
        settlement: settlementByCheckout.get(checkout.id) ?? null,
        settlementBills: (checkout.settlementBillIds ?? []).flatMap((id) => {
          const bill = billById.get(id);
          return bill ? [bill] : [];
        }),
      })),
    };
  }

  /** 验收单详情（含结算单快照与双侧关联） */
  async getById(id: string, access: CheckoutAccess) {
    const checkout = await this.dataSource.getRepository(Checkout).findOne({
      where: { id },
      relations: {
        lease: { room: { apartment: true }, tenant: true },
        masterLease: { apartment: true, landlord: true },
      },
    });
    if (!checkout) throw new NotFoundException('验收单不存在');
    assertCheckoutView(checkout, access);
    const settlement = await this.dataSource.getRepository(Settlement).findOne({
      where: { checkoutId: id },
      order: { createdAt: 'DESC' },
    });
    const settlementBills = checkout.settlementBillIds?.length
      ? await this.dataSource
          .getRepository(Bill)
          .findBy({ id: In(checkout.settlementBillIds) })
      : [];
    return { ...checkout, settlement: settlement ?? null, settlementBills };
  }
}
