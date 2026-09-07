import {
  Body,
  Controller,
  Delete,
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
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { GenerateExpensesResultDto } from '../dto/generate-expenses-result.dto';
import { GenerateExpensesDto } from '../dto/generate-expenses.dto';
import { VoidExpenseResponseDto } from '../dto/expense-response.dto';
import { ListExpensesQueryDto } from '../dto/list-expenses-query.dto';
import { RecordDisbursementDto } from '../dto/record-disbursement.dto';
import { RecordUtilityBillDto } from '../dto/record-utility-bill.dto';
import { Expense } from '../entities/expense.entity';
import { ExpenseEngineService } from '../services/expense-engine.service';
import { ExpensePaymentsService } from '../services/expense-payments.service';
import { ExpensesService } from '../services/expenses.service';

/** 应付接口（查看需 expense:view，操作需 expense:manage） */
@ApiTags('Expenses')
@Controller('staff/expenses')
export class ExpensesController {
  constructor(
    private readonly expensesService: ExpensesService,
    private readonly expenseEngine: ExpenseEngineService,
    private readonly expensePayments: ExpensePaymentsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOperation({ summary: '应付列表（可按状态/拿房合同筛选）' })
  @ApiOkResponse({ type: PaginatedResponse(Expense) })
  list(@Query() query: ListExpensesQueryDto) {
    return this.expensesService.list(query, query.page, query.pageSize);
  }

  @Post('generate')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '生成到期应付（幂等；作用域为生效拿房合同）' })
  @ApiCreatedResponse({ type: GenerateExpensesResultDto })
  generate(@Body() dto: GenerateExpensesDto) {
    return this.expenseEngine.generateExpenses({
      masterLeaseId: dto.masterLeaseId,
      today: dto.today ? new Date(dto.today) : undefined,
    });
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOperation({ summary: '应付详情' })
  @ApiNotFoundResponse({ description: '应付账单不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.expensesService.getById(id);
  }

  @Post(':id/utility-bill')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '录入房东水电账单（房东直缴合同，PENDING→UNPAID）' })
  @ApiNotFoundResponse({ description: '应付账单不存在' })
  @ApiBadRequestResponse({
    description: '当前应付状态不允许录入水电账单，或合同为抄表结算',
  })
  recordUtilityBill(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordUtilityBillDto,
  ) {
    return this.expensesService.recordUtilityBill(id, dto);
  }

  @Post(':id/pay')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '应付付款' })
  @ApiNotFoundResponse({ description: '应付账单不存在' })
  @ApiBadRequestResponse({
    description: '应付已结清/作废、总表水电数据待补齐或金额不合法',
  })
  pay(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordDisbursementDto,
  ) {
    return this.expensePayments.recordExpensePayment(id, user.id, dto);
  }

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '作废应付' })
  @ApiCreatedResponse({ type: VoidExpenseResponseDto })
  @ApiNotFoundResponse({ description: '应付账单不存在' })
  @ApiBadRequestResponse({ description: '当前应付状态不允许此操作' })
  void(@Param('id', ParseUUIDPipe) id: string) {
    return this.expensesService.void(id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '删除应付' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '应付账单不存在' })
  @ApiBadRequestResponse({ description: '当前应付状态不允许此操作' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.expensesService.remove(id);
    return { success: true };
  }
}
