import { Bill } from '../../bills/entities/bill.entity';
import { CheckoutInspectionDto } from '../../../shared/checkout-inspection.dto';
import { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import { SettleCheckoutDto } from '../dto/settle-checkout.dto';
import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import {
  settlementCashPermissions,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { CheckoutService } from '../checkout.service';
import { TerminateLeaseResultDto } from '../dto/terminate-lease-result.dto';

@ApiTags('Leases')
@Controller('staff/leases')
export class LeaseTerminationController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post(':id/checkout-plan')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    operationId: 'LeasesController_scheduleCheckout',
    summary: '发起退租',
  })
  @ApiCreatedResponse({ type: LeaseCheckoutPlanDto })
  scheduleCheckout(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() plan: LeaseCheckoutPlanDto,
  ) {
    return this.checkoutService.scheduleCheckout(id, plan);
  }

  @Delete(':id/checkout-plan')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    operationId: 'LeasesController_cancelCheckout',
    summary: '取消退租',
  })
  @ApiNoContentResponse()
  cancelCheckout(@Param('id', ParseUUIDPipe) id: string) {
    return this.checkoutService.cancelCheckout(id);
  }

  @Post(':id/checkout-plan/bills')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    operationId: 'LeasesController_prepareCheckoutBills',
    summary: '补齐并列出退租前未结清账单',
  })
  @ApiCreatedResponse({ type: [Bill] })
  prepareCheckoutBills(@Param('id', ParseUUIDPipe) id: string) {
    return this.checkoutService.prepareCheckoutBills(id);
  }

  @Post(':id/checkout-plan/inspection')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    operationId: 'LeasesController_saveInspection',
    summary: '保存现场验收记录',
  })
  @ApiCreatedResponse({ type: CheckoutInspectionDto })
  saveInspection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() inspection: CheckoutInspectionDto,
  ) {
    return this.checkoutService.saveInspection(id, inspection);
  }

  @Post(':id/checkout-plan/settle')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    operationId: 'LeasesController_settleCheckoutPlan',
    summary: '办理退租结算',
  })
  @ApiCreatedResponse({ type: TerminateLeaseResultDto })
  settleCheckoutPlan(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: SettleCheckoutDto,
  ) {
    return this.checkoutService.settleCheckoutPlan(
      id,
      dto,
      user.id,
      settlementCashPermissions(user.role?.permissions),
    );
  }
}
