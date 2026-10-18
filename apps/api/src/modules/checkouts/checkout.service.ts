import { Injectable } from '@nestjs/common';
import { CheckoutStatus } from './entities/checkout.entity';
import { TerminateLeaseDto } from './dto/terminate-lease.dto';
import { SettleCheckoutDto } from './dto/settle-checkout.dto';
import { CheckoutQueryService } from './services/checkout-query.service';
import { LeaseCheckoutService } from './services/lease-checkout.service';
import { CheckoutVoidService } from './services/checkout-void.service';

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

  /** 验收单列表（可按状态筛选，双侧共用） */
  list(status?: CheckoutStatus, page?: number, pageSize?: number) {
    return this.checkoutQueries.list(status, page, pageSize);
  }

  /** 验收单详情（含结算单快照与双侧关联） */
  getById(id: string) {
    return this.checkoutQueries.getById(id);
  }

  /** 租客侧退租（两阶段流程：发起退租 / 一次性完成结算） */
  terminateLease(leaseId: string, dto: TerminateLeaseDto, operatorId: string) {
    return this.leaseCheckout.terminateLease(leaseId, dto, operatorId);
  }

  /** 办理退租结算（退房结算页提交） */
  settleCheckout(
    checkoutId: string,
    operatorId: string,
    dto: SettleCheckoutDto,
  ) {
    return this.leaseCheckout.settleCheckout(checkoutId, operatorId, dto);
  }

  /** 作废结算（状态回退，允许重新结算） */
  void(id: string, reason: string) {
    return this.checkoutVoids.void(id, reason);
  }
}
