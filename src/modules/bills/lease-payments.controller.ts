import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { User } from '../users/entities/user.entity';
import { RecordPaymentDto } from './dto/record-payment.dto';
import { PaymentsService } from './payments.service';

/** 租约级收款接口（按账期从旧到新自动分摊销账） */
@Controller('leases')
export class LeasePaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(':id/payments')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  recordLeasePayment(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.paymentsService.recordLeasePayment(orgId, id, user.id, dto);
  }
}
