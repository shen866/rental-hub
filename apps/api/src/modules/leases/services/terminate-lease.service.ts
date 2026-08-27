import { Injectable } from '@nestjs/common';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { CheckoutService } from '../../checkouts/checkout.service';

/**
 * 退租门面（lease.terminate）：结算编排已抽取至 CheckoutService（B-7），
 * 保留原注入点供 LeasesController 与强制清退（forceTerminate）复用。
 */
@Injectable()
export class TerminateLeaseService {
  constructor(private readonly checkoutService: CheckoutService) {}

  async execute(
    leaseId: string,
    dto: TerminateLeaseDto,
    operatorId: string,
  ) {
    return this.checkoutService.terminateLease(leaseId, dto, operatorId);
  }
}
