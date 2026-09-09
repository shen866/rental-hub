import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { Disbursement } from '../entities/disbursement.entity';
import { ListDisbursementsQueryDto } from '../dto/list-disbursements-query.dto';
import { ExpensePaymentsService } from '../services/expense-payments.service';

/** 付款记录接口（查看需 expense:view） */
@ApiTags('Disbursements')
@Controller('staff/disbursements')
export class DisbursementsController {
  constructor(private readonly expensePayments: ExpensePaymentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOkResponse({ type: PaginatedResponse(Disbursement) })
  @ApiOperation({ summary: '付款记录列表（可按付款方式筛选）' })
  list(@Query() query: ListDisbursementsQueryDto) {
    return this.expensePayments.list(query.method, query.page, query.pageSize);
  }
}
