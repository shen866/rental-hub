import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import {
  Body,
  ForbiddenException,
  BadRequestException,
  Controller,
  Get,
  Query,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOperation,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  TransferHandoverDto,
  CheckoutMeterBalanceDto,
  TransferUtilityContextDto,
  TransferUtilityContextQueryDto,
} from '../dto/transfer-utility-context.dto';
import { RentSettlementService } from '../services/rent-settlement.service';
import { Bill } from '../../bills/entities/bill.entity';
import { CheckoutPaymentQuoteDto } from '../dto/checkout-payment-quote.dto';
import { SettleCheckoutDto } from '../dto/settle-checkout.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import {
  settlementCashPermissions,
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { CheckoutService } from '../checkout.service';
import { TerminateLeaseResultDto } from '../dto/terminate-lease-result.dto';

@ApiTags('Leases')
@SessionScope('business')
@Controller('staff/leases')
export class LeaseTerminationController {
  constructor(
    private readonly checkoutService: CheckoutService,
    private readonly rentSettlement: RentSettlementService,
  ) {}

  @Post(':id/transfer/prepare')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    operationId: 'LeasesController_prepareTransfer',
    summary: '补齐原房账单并核对押金和表计',
  })
  @ApiCreatedResponse({ type: TransferHandoverDto })
  prepareTransfer(@Param('id', ParseUUIDPipe) id: string) {
    return this.checkoutService.prepareTransfer(id);
  }

  @Get(':id/transfer/utility-context')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '查询换房时原房水电试算依据' })
  @ApiOkResponse({ type: TransferUtilityContextDto })
  transferUtilityContext(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: TransferUtilityContextQueryDto,
  ) {
    return this.rentSettlement.transferUtilityContext(id, query.terminateDate);
  }

  @Get(':id/checkout-plan/balance')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    operationId: 'LeasesController_checkoutBalance',
    summary: '查看退房前待收、持有押金和钥匙数量',
  })
  @ApiOkResponse({ type: CheckoutMeterBalanceDto })
  checkoutBalance(@Param('id', ParseUUIDPipe) id: string) {
    return this.checkoutService.checkoutBalance(id);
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

  @Post(':id/checkout-plan/payment-quote')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    operationId: 'LeasesController_quoteCheckoutPayment',
    summary: '按退房日补账并合并试算原待收和交接费用，试算不落账',
  })
  @ApiCreatedResponse({ type: CheckoutPaymentQuoteDto })
  quoteCheckoutPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: SettleCheckoutDto,
  ) {
    this.checkTransition(user, dto);
    return this.checkoutService.quoteCheckoutPayment(id, dto, user.id);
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
    this.checkTransition(user, dto);
    return this.checkoutService.settleCheckoutPlan(
      id,
      dto,
      user.id,
      settlementCashPermissions(user.role?.permissions),
    );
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
