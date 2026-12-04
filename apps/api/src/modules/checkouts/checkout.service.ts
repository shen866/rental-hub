import { CheckoutInspectionDto } from '../../shared/checkout-inspection.dto';
import { LeaseCheckoutPlanDto } from '../../shared/lease-checkout-plan.dto';
import type { settlementCashPermissions } from '../identity/permissions.constants';
import { Injectable } from '@nestjs/common';
import { ListCheckoutsQueryDto } from './dto/list-checkouts-query.dto';
import { SettleCheckoutDto } from './dto/settle-checkout.dto';
import { CheckoutQueryService } from './services/checkout-query.service';
import { LeaseCheckoutService } from './services/lease-checkout.service';
import { CheckoutVoidService } from './services/checkout-void.service';
import { User } from '../identity/entities/user.entity';
import { checkoutAccessOf } from './services/checkout-access';

/**
 * 退房结算模块对控制器的统一入口（B-7/B-8）：只负责转发，
 * 查询、租客侧退租结算与作废分别由独立服务承担。
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly checkoutQueries: CheckoutQueryService,
    private readonly leaseCheckout: LeaseCheckoutService,
    private readonly checkoutVoids: CheckoutVoidService,
  ) {}

  /** 验收单列表（按当前用户权限过滤双侧数据） */
  list(user: User, query: ListCheckoutsQueryDto) {
    return this.checkoutQueries.list(query, checkoutAccessOf(user));
  }

  /** 验收单详情（含结算单快照与双侧关联） */
  getById(id: string, user: User) {
    return this.checkoutQueries.getById(id, checkoutAccessOf(user));
  }

  scheduleCheckout(leaseId: string, plan: LeaseCheckoutPlanDto) {
    return this.leaseCheckout.scheduleCheckout(leaseId, plan);
  }

  cancelCheckout(leaseId: string) {
    return this.leaseCheckout.cancelCheckout(leaseId);
  }

  prepareCheckoutBills(leaseId: string) {
    return this.leaseCheckout.prepareCheckoutBills(leaseId);
  }

  saveInspection(leaseId: string, inspection: CheckoutInspectionDto) {
    return this.leaseCheckout.saveInspection(leaseId, inspection);
  }

  quoteCheckoutPayment(
    leaseId: string,
    dto: SettleCheckoutDto,
    operatorId: string,
  ) {
    return this.leaseCheckout.quoteCheckoutPayment(leaseId, dto, operatorId);
  }

  settleCheckoutPlan(
    leaseId: string,
    dto: SettleCheckoutDto,
    operatorId: string,
    cashPermissions: ReturnType<typeof settlementCashPermissions>,
  ) {
    return this.leaseCheckout.settleCheckoutPlan(
      leaseId,
      dto,
      operatorId,
      cashPermissions,
    );
  }

  /** 作废房东侧退房结算 */
  void(id: string, reason: string, user: User) {
    return this.checkoutVoids.void(id, reason, user.id, checkoutAccessOf(user));
  }
}
