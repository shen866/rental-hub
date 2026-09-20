import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { CheckoutService } from '../checkout.service';
import { TerminateLeaseResultDto } from '../dto/terminate-lease-result.dto';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';

/**
 * 退租端点（lease.terminate）：路由归属 staff/leases 以保持 API 契约不变，
 * 编排实现归属 checkouts 域（CheckoutService，B-7）。
 */
@ApiTags('Leases')
@Controller('staff/leases')
export class LeaseTerminationController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post(':id/terminate')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    // operationId 显式保持原名：端点自 LeasesController 迁入后，
    // OpenAPI 契约与 orval 生成的 hook 名（useLeasesControllerTerminate）不变
    operationId: 'LeasesController_terminate',
    summary:
      '退租（两阶段流程：initiateOnly=true 只发起退租生成待结算验收单；缺省一步完成结算）',
  })
  @ApiCreatedResponse({ type: TerminateLeaseResultDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '仅生效租约可以退租' })
  terminate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: TerminateLeaseDto,
  ) {
    return this.checkoutService.terminateLease(id, dto, user.id);
  }
}
