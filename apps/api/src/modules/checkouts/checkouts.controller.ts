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
import { SettleCheckoutDto } from './dto/settle-checkout.dto';
import { TerminateLeaseResultDto } from './dto/terminate-lease-result.dto';
import { VoidCheckoutDto } from './dto/void-checkout.dto';
import { CheckoutService } from './checkout.service';
import { CheckoutDetailDto } from './dto/checkout-detail.dto';
import { Checkout } from './entities/checkout.entity';
import { Settlement } from './entities/settlement.entity';

/** 退房验收单接口（B-7/B-8：查询 + 结算作废重算） */
@ApiTags('Checkouts')
@ApiBearerAuth()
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

  @Post(':id/settle')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    summary:
      '办理退租结算（两阶段流程：录入定损/终表读数/租金结算方式/押金退付，生成轧差结算账单）',
  })
  @ApiCreatedResponse({ type: TerminateLeaseResultDto })
  @ApiNotFoundResponse({ description: '验收单不存在' })
  @ApiBadRequestResponse({ description: '仅待结算的租客侧验收单可以办理结算' })
  settle(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: SettleCheckoutDto,
  ) {
    return this.checkoutService.settleCheckout(id, user.id, dto);
  }

  @Post(':id/void')
  @RequireAny(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({
    summary: '作废结算（settlement 置 VOID 留痕，状态回退，允许重新结算）',
  })
  @ApiCreatedResponse({ description: '作废后的验收单详情（含 VOID 结算单）' })
  @ApiNotFoundResponse({ description: '验收单不存在' })
  @ApiBadRequestResponse({ description: '仅待结算或已结算的验收单可以作废' })
  void(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: VoidCheckoutDto,
  ): Promise<Checkout & { settlement: Settlement | null }> {
    return this.checkoutService.void(id, dto.reason, user);
  }
}
