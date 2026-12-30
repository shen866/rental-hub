import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../identity/permissions.constants';
import {
  LeaseCheckoutPlanDto,
  CheckoutCancellationDto,
} from '../../../shared/lease-checkout-plan.dto';
import { LeaseCheckoutPlansService } from '../services/lease-checkout-plans.service';
@ApiTags('Leases')
@SessionScope('business')
@Controller('staff/leases')
export class LeaseCheckoutPlansController {
  constructor(private readonly plans: LeaseCheckoutPlansService) {}
  @Get(':id/checkout-cancellations')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({
    operationId: 'LeasesController_checkoutCancellations',
    summary: '查询取消退房预约记录',
  })
  @ApiOkResponse({ type: [CheckoutCancellationDto] })
  cancellations(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.cancellations(id);
  }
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
    return this.plans.scheduleCheckout(id, plan);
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
    return this.plans.cancelCheckout(id);
  }
}
