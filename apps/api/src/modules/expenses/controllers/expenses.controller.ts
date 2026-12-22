import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import {
  Body,
  Res,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  ForbiddenException,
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
  ApiConsumes,
  ApiProduces,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { VoucherExpenseDto } from '../dto/manual-expense.dto';
import { ExpenseAudit } from '../entities/expense-audit.entity';
import {
  ManualExpenseDto,
  AdjustManualExpenseDto,
} from '../dto/manual-expense.dto';
import { ManualExpensesService } from '../services/manual-expenses.service';
import { BillingAttempt } from '../../../shared/database/billing-attempt.entity';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import {
  PERMISSIONS,
  hasPermission,
} from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { VoidExpenseResponseDto } from '../dto/expense-response.dto';
import { ExpenseSummaryQueryDto } from '../dto/expense-summary-query.dto';
import { ExpenseSummaryResponseDto } from '../dto/expense-summary-response.dto';
import { ListExpensesQueryDto } from '../dto/list-expenses-query.dto';
import { RecordDisbursementDto } from '../dto/record-disbursement.dto';
import { Expense } from '../entities/expense.entity';
import { Disbursement } from '../entities/disbursement.entity';
import { ExpenseEngineService } from '../services/expense-engine.service';
import { ExpensePaymentsService } from '../services/expense-payments.service';
import { ExpensesService } from '../services/expenses.service';

/** 应付制单、调整和付款分别授权 */
@ApiTags('Expenses')
@SessionScope('business')
@Controller('staff/expenses')
export class ExpensesController {
  constructor(
    private readonly manualExpenses: ManualExpensesService,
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

  @Post('manual')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiCreatedResponse({ type: Expense })
  createManual(@Body() input: ManualExpenseDto, @CurrentUser() user: User) {
    return this.register(input, user);
  }
  @Post('manual/with-voucher')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }),
  )
  @ApiCreatedResponse({ type: Expense })
  withVoucher(
    @Body() input: VoucherExpenseDto,
    @CurrentUser() user: User,
    @UploadedFile(new ParseFilePipe()) file: Express.Multer.File,
  ) {
    return this.register(input, user, file);
  }
  @Get(':id/voucher')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiProduces('application/octet-stream')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async voucher(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const data = await this.manualExpenses.voucher(id);
    res
      .set('Cache-Control', 'no-store')
      .set('X-Content-Type-Options', 'nosniff')
      .attachment('voucher.' + data.voucherName?.split('.').pop())
      .send(data.voucherData);
  }
  /** 普通登记与带凭证登记共用付款权限校验。 */
  private register(
    input: ManualExpenseDto,
    user: User,
    file?: Express.Multer.File,
  ) {
    if (
      input.paid !== false &&
      !hasPermission(user.role?.permissions ?? [], PERMISSIONS.DISBURSEMENT_PAY)
    )
      throw new ForbiddenException('登记已付款支出需要登记付款权限');
    return this.manualExpenses.create(input, user.id, file);
  }

  @Post(':id/adjust')
  @RequirePermissions(PERMISSIONS.EXPENSE_ADJUST)
  @ApiOkResponse({ type: Expense })
  adjustManual(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AdjustManualExpenseDto,
    @CurrentUser() user: User,
  ) {
    return this.manualExpenses.adjust(id, input, user.id);
  }

  @Get(':id/history')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOkResponse({ type: [ExpenseAudit] })
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.manualExpenses.history(id);
  }

  @Get('failures')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOkResponse({ type: [BillingAttempt] })
  failures() {
    return this.expenseEngine.failures();
  }

  @Post('failures/:id/retry')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  retryFailure(@Param('id', ParseUUIDPipe) id: string) {
    return this.expenseEngine.retryFailure(id);
  }

  @Get('summary')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOperation({ summary: '支出汇总（按类别，某账期 YYYY-MM）' })
  @ApiOkResponse({ type: ExpenseSummaryResponseDto })
  summary(@Query() query: ExpenseSummaryQueryDto) {
    return this.expensesService.summary(query.period, query.apartmentId);
  }

  @Get('master-leases/:id/outstanding')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOkResponse({ type: Number })
  outstanding(@Param('id', ParseUUIDPipe) id: string) {
    return this.expensesService.outstanding(id);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOperation({ summary: '应付详情' })
  @ApiNotFoundResponse({ description: '应付账单不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.expensesService.getById(id);
  }

  @Post(':id/recover')
  @RequirePermissions(PERMISSIONS.DISBURSEMENT_CORRECT)
  @ApiOperation({ summary: '登记多付应付的实际追回（写负向付款流水）' })
  @ApiCreatedResponse({ type: Disbursement })
  recover(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordDisbursementDto,
  ) {
    return this.expensePayments.recordExpensePayment(id, user.id, {
      ...dto,
      amount: -dto.amount,
    });
  }

  @Post(':id/pay')
  @RequirePermissions(PERMISSIONS.DISBURSEMENT_PAY)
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
  @RequirePermissions(PERMISSIONS.EXPENSE_ADJUST)
  @ApiOperation({ summary: '作废应付' })
  @ApiCreatedResponse({ type: VoidExpenseResponseDto })
  @ApiNotFoundResponse({ description: '应付账单不存在' })
  @ApiBadRequestResponse({ description: '当前应付状态不允许此操作' })
  void(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.expensesService.void(id, user.id);
  }
}
