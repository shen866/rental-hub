import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../../common/decorators/api-organization-id.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgId } from '../../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../organizations/permissions.constants';
import { User } from '../../users/entities/user.entity';
import { RecordPaymentDto } from '../dto/record-payment.dto';
import { PaymentsService } from '../services/payments.service';

/** 租约级收款接口（按账期从旧到新自动分摊销账） */
@ApiTags('LeasePayments')
@ApiOrganizationId()
@Controller('leases')
export class LeasePaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(':id/payments')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '租约收款（按账期从旧到新自动分摊销账）' })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '收款金额必须大于 0' })
  recordLeasePayment(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.paymentsService.recordLeasePayment(orgId, id, user.id, dto);
  }
}
