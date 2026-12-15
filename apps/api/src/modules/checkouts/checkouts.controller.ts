import { SessionScope } from '../../common/decorators/session-scope.decorator';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { RequireAny } from '../../common/decorators/require-any-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import { User } from '../identity/entities/user.entity';
import { ListCheckoutsQueryDto } from './dto/list-checkouts-query.dto';
import { VoidCheckoutDto } from './dto/void-checkout.dto';
import { CheckoutService } from './checkout.service';
import { CheckoutDetailDto } from './dto/checkout-detail.dto';
import { Checkout } from '../inspections/entities/checkout.entity';
import { Settlement } from './entities/settlement.entity';

/** 退房验收单接口（B-7/B-8：查询 + 结算作废重算） */
@ApiTags('Checkouts')
@ApiBearerAuth()
@SessionScope('business')
@Controller('staff/checkouts')
export class CheckoutsController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Get()
  @RequireAny(PERMISSIONS.LEASE_VIEW, PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '验收单列表（按权限过滤双侧数据）' })
  @ApiOkResponse({ type: PaginatedResponse(CheckoutDetailDto) })
  list(@CurrentUser() user: User, @Query() query: ListCheckoutsQueryDto) {
    return this.checkoutService.list(user, query);
  }

  @Get(':id')
  @RequireAny(PERMISSIONS.LEASE_VIEW, PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '验收单详情（含结算单快照）' })
  @ApiOkResponse({ type: CheckoutDetailDto })
  @ApiNotFoundResponse({ description: '验收单不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.checkoutService.getById(id, user);
  }

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.CHECKOUT_VOID)
  @ApiOperation({
    summary: '作废无净现金的退房结算',
  })
  @ApiCreatedResponse({ description: '作废后的验收单详情（含 VOID 结算单）' })
  @ApiNotFoundResponse({ description: '验收单不存在' })
  @ApiBadRequestResponse({
    description: '验收单状态或结算流水不允许作废',
  })
  void(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: VoidCheckoutDto,
  ): Promise<Checkout & { settlement: Settlement | null }> {
    return this.checkoutService.void(id, dto.reason, user);
  }
}
