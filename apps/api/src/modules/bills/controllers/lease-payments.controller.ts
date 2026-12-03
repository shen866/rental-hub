import {
  BadRequestException,
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import {
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { RecordLeasePaymentDto } from '../dto/record-payment.dto';
import { BillDifferencesService } from '../services/bill-differences.service';
import { Payment } from '../entities/payment.entity';
import { PaymentsService } from '../services/payments.service';

/** 租约级收款接口（按账期从旧到新自动分摊销账） */
@ApiTags('LeasePayments')
@Controller('staff/leases')
export class LeasePaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly differences: BillDifferencesService,
  ) {}

  @Post(':id/payments')
  @RequirePermissions(PERMISSIONS.PAYMENT_COLLECT)
  @ApiOperation({
    summary: '统一收款：指定账单优先，其余按账期分摊，余款转预付款',
  })
  @ApiCreatedResponse({ type: [Payment] })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '收款金额必须大于 0' })
  async recordLeasePayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordLeasePaymentDto,
  ) {
    if (dto.discountAmount) {
      if (dto.statementIds?.length)
        throw new BadRequestException('减免收款须指定一项原费用');
      return [
        await this.differences.collectWithReduction(
          dto.reductionBillId,
          dto,
          user.id,
          hasPermission(user.role?.permissions ?? [], PERMISSIONS.BILL_ADJUST),
          id,
        ),
      ];
    }
    if (dto.reductionBillId) throw new BadRequestException('请填写减免金额');
    return this.paymentsService.recordLeasePayment(id, user.id, dto);
  }
}
