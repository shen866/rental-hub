import {
  settlementCashPermissions,
  hasPermission,
  PERMISSIONS,
} from '../identity/permissions.constants';
import {
  Injectable,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { ListCheckoutsQueryDto } from './dto/list-checkouts-query.dto';
import { SettleCheckoutDto } from './dto/settle-checkout.dto';
import { CheckoutQueryService } from './services/checkout-query.service';
import { LeaseCheckoutService } from './services/lease-checkout.service';
import { CheckoutVoidService } from './services/checkout-void.service';
import { User } from '../identity/entities/user.entity';
import { checkoutAccessOf } from './services/checkout-access';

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

  prepareTransfer(leaseId: string) {
    return this.leaseCheckout.prepareTransfer(leaseId);
  }

  checkoutBalance(leaseId: string) {
    return this.leaseCheckout.checkoutBalance(leaseId);
  }

  prepareCheckoutBills(leaseId: string) {
    return this.leaseCheckout.prepareCheckoutBills(leaseId);
  }

  quoteCheckoutPayment(leaseId: string, dto: SettleCheckoutDto, user: User) {
    this.checkTransition(user, dto);
    return this.leaseCheckout.quoteCheckoutPayment(leaseId, dto, user.id);
  }

  settleCheckoutPlan(leaseId: string, dto: SettleCheckoutDto, user: User) {
    this.checkTransition(user, dto);
    return this.leaseCheckout.settleCheckoutPlan(
      leaseId,
      dto,
      user.id,
      settlementCashPermissions(user.role?.permissions),
    );
  }

  /** 作废房东侧退房结算 */
  void(id: string, reason: string, user: User) {
    return this.checkoutVoids.void(id, reason, user.id, checkoutAccessOf(user));
  }
  /** 试算和落账采用相同的换表确认权限，普通交接不新增权限要求。 */
  private checkTransition(user: User, dto: SettleCheckoutDto) {
    if (!dto.waterTransition && !dto.powerTransition) return;
    const permissions = user.role?.permissions ?? [];
    if (
      !hasPermission(permissions, PERMISSIONS.METER_RECORD) ||
      !hasPermission(permissions, PERMISSIONS.METER_TRANSITION_CONFIRM)
    )
      throw new ForbiddenException('换表或回零须有抄表和衔接确认权限');
    if (
      (dto.waterTransition && dto.finalWaterReading == null) ||
      (dto.powerTransition && dto.finalPowerReading == null)
    )
      throw new BadRequestException('请填写换表或回零后的终读数');
  }
}
