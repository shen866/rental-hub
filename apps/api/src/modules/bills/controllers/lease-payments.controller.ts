import { SessionScope } from '../../../common/decorators/session-scope.decorator';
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
import { RecordLeasePaymentDto } from '../dto/record-payment.dto';
import { Payment } from '../entities/payment.entity';
import { PaymentsService } from '../services/payments.service';

/** 租约级收款接口（按账期从旧到新自动分摊销账） */
@ApiTags('LeasePayments')
@SessionScope('business')
@Controller('staff/leases')
export class LeasePaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(':id/payments')
  @RequirePermissions(PERMISSIONS.PAYMENT_COLLECT)
  @ApiOperation({
    summary: '统一收款：指定账单优先，其余按账期分摊，余款转预付款',
  })
  @ApiCreatedResponse({ type: [Payment] })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '收款金额必须大于 0' })
  recordLeasePayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordLeasePaymentDto,
  ) {
    return this.paymentsService.recordLeasePayment(id, user.id, dto);
  }
}
