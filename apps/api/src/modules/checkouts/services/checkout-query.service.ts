import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { paginate } from '../../../common/utils/paginate';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { Bill } from '../../bills/entities/bill.entity';
import { Checkout } from '../../inspections/entities/checkout.entity';
import { ListCheckoutsQueryDto } from '../dto/list-checkouts-query.dto';
import { Settlement } from '../entities/settlement.entity';
import { assertCheckoutView, CheckoutAccess } from './checkout-access';

/** 验收单查询（双侧共用）：列表附带结算快照与结算账单收付状态，作废后可查看最后的历史结算单 */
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
        /** 当前结算单快照，全部作废时显示最后一张 */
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
    const settlements = await this.settlementSnapshots(checkoutIds);
    const settlementByCheckout = new Map(
      settlements.map((settlement) => [settlement.checkoutId, settlement]),
    );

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
    const [settlement] = await this.settlementSnapshots([id]);
    const settlementBills = checkout.settlementBillIds?.length
      ? await this.dataSource
          .getRepository(Bill)
          .findBy({ id: In(checkout.settlementBillIds) })
      : [];
    return { ...checkout, settlement: settlement ?? null, settlementBills };
  }
  /** 每张验收单取有效结算；仅剩作废凭据时，保留最近一份供查询。 */
  private settlementSnapshots(checkoutIds: string[]) {
    return this.dataSource
      .getRepository(Settlement)
      .createQueryBuilder('settlement')
      .distinctOn(['settlement.checkoutId'])
      .where('settlement."checkoutId" IN (:...checkoutIds)', { checkoutIds })
      .orderBy('settlement.checkoutId', 'ASC')
      .addOrderBy(
        "CASE WHEN settlement.status = 'VOID' THEN 1 ELSE 0 END",
        'ASC',
      )
      .addOrderBy('settlement.createdAt', 'DESC')
      .addOrderBy('settlement.id', 'DESC')
      .getMany();
  }
}
