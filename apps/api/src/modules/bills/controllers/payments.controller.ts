import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { ListPaymentsQueryDto } from '../dto/list-payments-query.dto';
import { Payment } from '../entities/payment.entity';
import { PaymentsService } from '../services/payments.service';

/** 收款记录接口（查看需 bill:view） */
@ApiTags('Payments')
@Controller('staff/payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '收款记录列表（可按收款方式筛选）' })
  @ApiOkResponse({ type: PaginatedResponse(Payment) })
  list(@Query() query: ListPaymentsQueryDto) {
    return this.paymentsService.list(query.method, query.page, query.pageSize);
  }
}
