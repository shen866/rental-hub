import { SessionScope } from '../../../common/decorators/session-scope.decorator';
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
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { ListPaymentsQueryDto } from '../dto/list-payments-query.dto';
import { ReversePaymentDto } from '../dto/reverse-payment.dto';
import { RecordRefundDto } from '../dto/record-refund.dto';
import {
  PaymentSummaryDto,
  PaymentSummaryQueryDto,
} from '../dto/payment-summary.dto';
import { Payment } from '../entities/payment.entity';
import { PaymentRefund } from '../entities/payment-refund.entity';
import { PaymentsService } from '../services/payments.service';

class PaymentListItemDto extends Payment {
  @ApiProperty({ type: [PaymentRefund] }) refunds: PaymentRefund[];
}

/** 收款记录接口（查看需 bill:view，冲正需 bill:manage） */
@ApiTags('Payments')
@SessionScope('business')
@Controller('staff/payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '收款记录列表（可按收款方式与收款时间范围筛选）' })
  @ApiOkResponse({ type: PaginatedResponse(PaymentListItemDto) })
  list(@Query() query: ListPaymentsQueryDto) {
    return this.paymentsService.list(query);
  }

  @Get('summary')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOkResponse({ type: PaymentSummaryDto })
  summary(@Query() query: PaymentSummaryQueryDto) {
    return this.paymentsService.monthSummary(query.period);
  }

  @Get(':id/refunds')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '按原收款查询退款记录' })
  @ApiOkResponse({ type: [PaymentRefund] })
  listRefunds(@Param('id', ParseUUIDPipe) id: string) {
    return this.paymentsService.listRefunds(id);
  }

  @Post(':id/refunds')
  @RequirePermissions(PERMISSIONS.PAYMENT_REFUND)
  @ApiOperation({ summary: '登记原收款退款（保留原收款与核销历史）' })
  @ApiCreatedResponse({ type: PaymentRefund })
  @ApiNotFoundResponse({ description: '收款流水不存在' })
  @ApiBadRequestResponse({ description: '退款金额超过原收款可退余额' })
  refund(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordRefundDto,
  ) {
    return this.paymentsService.recordPaymentRefund(id, user.id, dto);
  }

  @Post(':id/reverse')
  @RequirePermissions(PERMISSIONS.PAYMENT_REFUND)
  @ApiOperation({
    summary: '收款流水冲正（整笔红冲负向流水，原流水留痕并重算账单状态）',
  })
  @ApiCreatedResponse({ type: Payment })
  @ApiNotFoundResponse({ description: '收款流水不存在' })
  @ApiBadRequestResponse({
    description: '退付/冲正流水不可冲正，或该流水已冲正',
  })
  reverse(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: ReversePaymentDto,
  ) {
    return this.paymentsService.reversePayment(id, user.id, dto.note);
  }
}
