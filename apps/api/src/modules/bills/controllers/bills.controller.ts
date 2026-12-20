import { AuditService } from '../../audit';
import { StatementCopyDto } from '../dto/bill-statement.dto';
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
import { BillDifferencesService } from '../services/bill-differences.service';
import { CreateBillDifferenceDto } from '../dto/create-bill-difference.dto';
import {
  BillStatementDto,
  BillStatementQueryDto,
} from '../dto/bill-statement.dto';
import { BillingAttempt } from '../../../shared/database/billing-attempt.entity';
import { BillAudit } from '../entities/bill-audit.entity';
import { RecordRefundDto } from '../dto/record-refund.dto';
import { Payment } from '../entities/payment.entity';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { BillingEngineService } from '../services/billing-engine.service';
import { BillsService } from '../services/bills.service';
import {
  BillStatusCountsDto,
  BillStatusCountsQueryDto,
} from '../dto/bill-status-counts.dto';
import {
  LeaseBillGroupDto,
  LeaseBillGroupsQueryDto,
} from '../dto/lease-bill-group.dto';
import { ListBillsQueryDto } from '../dto/list-bills-query.dto';
import { OverdueSummaryResponseDto } from '../dto/overdue-summary-response.dto';
import {
  LeasePendingSummaryDto,
  PendingSummaryDto,
} from '../dto/pending-summary.dto';
import { CashReceiptDto } from '../dto/record-payment.dto';
import {
  UtilityReadingContextDto,
  UtilityReadingDto,
} from '../dto/utility-reading.dto';
import {
  ApplyUtilityReadingsBatchDto,
  UtilityReadingBatchItemResultDto,
} from '../dto/utility-reading-batch.dto';
import { WriteOffBillDto } from '../dto/write-off-bill.dto';
import { Bill } from '../entities/bill.entity';
import {
  BillDetailResponseDto,
  BillResponseDto,
  VoidBillResponseDto,
} from '../dto/bill-response.dto';
import { PaymentsService } from '../services/payments.service';

/** 账单接口（查看需 bill:view，操作需 bill:manage） */
@ApiTags('Bills')
@SessionScope('business')
@Controller('staff/bills')
export class BillsController {
  constructor(
    private readonly audit: AuditService,
    private readonly differences: BillDifferencesService,
    private readonly billsService: BillsService,
    private readonly billingEngine: BillingEngineService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary:
      '应收费用明细列表（服务端分页；按状态/逾期/关键词/公寓/租约筛选，附派生 isOverdue）',
  })
  @ApiOkResponse({ type: PaginatedResponse(Bill) })
  list(@Query() query: ListBillsQueryDto) {
    return this.billsService.list(query);
  }

  @Get('status-counts')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary:
      '费用明细分段计数（全部/逾期/待收/待核实/已结清，支持关键词/公寓/租约筛选）',
  })
  @ApiOkResponse({ type: BillStatusCountsDto })
  statusCounts(@Query() query: BillStatusCountsQueryDto) {
    return this.billsService.statusCounts(query);
  }

  @Get('lease-groups')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary: '按租约分组的未结费用明细（按房间视图，服务端分页，逾期分组置顶）',
  })
  @ApiOkResponse({ type: PaginatedResponse(LeaseBillGroupDto) })
  leaseGroups(@Query() query: LeaseBillGroupsQueryDto) {
    return this.billsService.leaseGroups(query);
  }

  @Get('pending-summary')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary: '待收汇总（仪表盘：未结笔数/金额、今日到期笔数/金额）',
  })
  @ApiOkResponse({ type: PendingSummaryDto })
  pendingSummary() {
    return this.billsService.pendingSummary();
  }

  @Get('pending-by-lease')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary: '按租约聚合待收（租约列表「待收」列与一键收款入口）',
  })
  @ApiOkResponse({ type: [LeasePendingSummaryDto] })
  pendingByLease() {
    return this.billsService.pendingByLease();
  }

  @Get('overdue-summary')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary: '逾期汇总（逾期单数 + 金额合计，支持按租客/公寓分组）',
  })
  @ApiOkResponse({ type: OverdueSummaryResponseDto })
  overdueSummary(): Promise<OverdueSummaryResponseDto> {
    return this.billsService.overdueSummary();
  }

  @Get('failures')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOkResponse({ type: [BillingAttempt] })
  failures() {
    return this.billingEngine.failures();
  }

  @Post('failures/:id/retry')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  retryFailure(@Param('id', ParseUUIDPipe) id: string) {
    return this.billingEngine.retryFailure(id);
  }

  @Get('statements')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '按出账单据查询完整费用明细和收款情况' })
  @ApiOkResponse({ type: PaginatedResponse(BillStatementDto) })
  statements(@Query() query: BillStatementQueryDto) {
    return this.billsService.statements(query);
  }

  @Get('statements/:id')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOkResponse({ type: BillStatementDto })
  statement(@Param('id', ParseUUIDPipe) id: string) {
    return this.billsService.statement(id);
  }

  @Get('statements/:id/copies')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '查询本公寓账单分享复制记录' })
  @ApiOkResponse({ type: [StatementCopyDto] })
  async copies(@Param('id', ParseUUIDPipe) id: string) {
    await this.billsService.statement(id);
    return this.audit.statementCopies(id);
  }

  @Post('statements/:id/copies')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '账单文本复制成功后登记时间' })
  @ApiCreatedResponse({ type: StatementCopyDto })
  async recordCopy(@Param('id', ParseUUIDPipe) id: string) {
    await this.billsService.statement(id);
    const row = await this.audit.record({
      action: 'statement.copy',
      targetType: 'statement',
      targetId: id,
    });
    return { id: row.id, createdAt: row.createdAt };
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '单项费用详情及收款、差额记录' })
  @ApiOkResponse({ type: BillDetailResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  getById(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BillDetailResponseDto> {
    return this.billsService.getById(id);
  }

  @Post(':id/differences')
  @RequirePermissions(PERMISSIONS.BILL_ADJUST)
  @ApiOperation({
    summary: '已出账费用开具关联补收、减免或退款差额单，原单金额不变',
  })
  @ApiCreatedResponse({ type: BillResponseDto })
  createDifference(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateBillDifferenceDto,
    @CurrentUser() user: User,
  ) {
    return this.differences.create(id, dto, user.id);
  }

  @Get(':id/history')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOkResponse({ type: [BillAudit] })
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.billsService.history(id);
  }

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.BILL_VOID)
  @ApiOperation({ summary: '作废账单' })
  @ApiCreatedResponse({ type: VoidBillResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '当前账单状态不允许此操作' })
  void(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.billsService.void(id, user.id);
  }

  @Post(':id/write-off')
  @RequirePermissions(PERMISSIONS.BILL_WRITE_OFF)
  @ApiOperation({ summary: '核销账单（确认收不回的尾账转 WRITTEN_OFF）' })
  @ApiCreatedResponse({ type: BillResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '当前账单状态不允许核销' })
  writeOff(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WriteOffBillDto,
    @CurrentUser() user: User,
  ) {
    return this.billsService.writeOff(id, dto.note, user.id);
  }

  @Post('utility-readings/batch')
  @RequirePermissions(PERMISSIONS.METER_RECORD)
  @ApiOperation({
    summary: '批量补录分表读数，同一租约本次成功确认的费用合开新账单',
  })
  @ApiOkResponse({ type: [UtilityReadingBatchItemResultDto] })
  applyUtilityReadingBatch(@Body() dto: ApplyUtilityReadingsBatchDto) {
    return this.billingEngine.applyUtilityReadingsBatch(dto);
  }

  @Get(':id/utility-reading')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '账单抄表上下文（上期水电读数回显）' })
  @ApiOkResponse({ type: UtilityReadingContextDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  getUtilityReadingContext(@Param('id', ParseUUIDPipe) id: string) {
    return this.billingEngine.getUtilityReadingContext(id);
  }

  @Post(':id/utility-reading')
  @RequirePermissions(PERMISSIONS.METER_RECORD)
  @ApiOperation({ summary: '录入水电读数并计入账单' })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '账单缺少水电项目或读数不合法' })
  applyUtilityReading(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UtilityReadingDto,
  ) {
    return this.billingEngine.applyUtilityReadingToBill(id, dto);
  }

  @Post(':id/retry-billing')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '水电账单重新出账' })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({
    description: '仅包含水电项目的账单需要重新出账',
  })
  async retryBilling(@Param('id', ParseUUIDPipe) id: string) {
    return this.billingEngine.retryBillBilling(id);
  }

  @Post(':id/refunds')
  @RequirePermissions(PERMISSIONS.PAYMENT_REFUND)
  @ApiOperation({
    summary: '结算、合同外费用及差额调整单退付登记（实际退付，不发起转账）',
  })
  @ApiCreatedResponse({ type: Payment })
  recordRefund(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordRefundDto,
  ) {
    return this.paymentsService.recordRefund(id, user.id, dto);
  }

  @Post('statements/:id/recoveries')
  @RequirePermissions(PERMISSIONS.PAYMENT_COLLECT)
  @ApiOperation({ summary: '整张账单登记追缴，按账单内剩余核销损失分摊' })
  @ApiCreatedResponse({ type: Payment })
  recoverStatement(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: CashReceiptDto,
  ) {
    return this.paymentsService.recoverStatement(id, user.id, dto);
  }
}
