import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import {
  Body,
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
    summary: '按验收与当前账单试算现场结算净额',
  })
  @ApiCreatedResponse({ type: CheckoutPaymentQuoteDto })
  quoteCheckoutPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: SettleCheckoutDto,
  ) {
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
    return this.checkoutService.settleCheckoutPlan(
      id,
      dto,
      user.id,
      settlementCashPermissions(user.role?.permissions),
    );
  }
}
