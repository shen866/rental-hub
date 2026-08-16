import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiOrganizationId } from '../../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../organizations/permissions.constants';
import { ListPaymentsQueryDto } from '../dto/list-payments-query.dto';
import { PaymentsService } from '../services/payments.service';

/** 收款记录接口（查看需 bill:view） */
@ApiTags('Payments')
@ApiOrganizationId()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '收款记录列表（可按收款方式筛选）' })
  list(@OrgId() orgId: string, @Query() query: ListPaymentsQueryDto) {
    return this.paymentsService.list(orgId, query.method);
  }
}
