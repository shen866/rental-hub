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
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { ListDisbursementsQueryDto } from '../dto/list-disbursements-query.dto';
import { ReverseDisbursementDto } from '../dto/reverse-disbursement.dto';
import { Disbursement } from '../entities/disbursement.entity';
import { ExpensePaymentsService } from '../services/expense-payments.service';

/** 付款记录接口（查看需 expense:view，冲正需 expense:manage） */
@ApiTags('Disbursements')
@SessionScope('business')
@Controller('staff/disbursements')
export class DisbursementsController {
  constructor(private readonly expensePayments: ExpensePaymentsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOkResponse({ type: PaginatedResponse(Disbursement) })
  @ApiOperation({ summary: '付款记录列表（可按付款方式与付款时间范围筛选）' })
  list(@Query() query: ListDisbursementsQueryDto) {
    return this.expensePayments.list(query);
  }

  @Post(':id/reverse')
  @RequirePermissions(PERMISSIONS.DISBURSEMENT_CORRECT)
  @ApiOperation({
    summary: '付款流水冲正（整笔红冲负向流水，原流水留痕并重算应付状态）',
  })
  @ApiCreatedResponse({ type: Disbursement })
  @ApiNotFoundResponse({ description: '付款流水不存在' })
  @ApiBadRequestResponse({ description: '冲正流水不可再冲正，或该流水已冲正' })
  reverse(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: ReverseDisbursementDto,
  ) {
    return this.expensePayments.reverseDisbursement(id, user.id, dto.note);
  }
}
