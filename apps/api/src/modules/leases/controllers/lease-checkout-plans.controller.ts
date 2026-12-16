import { SessionScope } from '../../../common/decorators/session-scope.decorator';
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
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import { LeaseCheckoutPlansService } from '../services/lease-checkout-plans.service';
@ApiTags('Leases')
@SessionScope('business')
@Controller('staff/leases')
export class LeaseCheckoutPlansController {
  constructor(private readonly plans: LeaseCheckoutPlansService) {}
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
