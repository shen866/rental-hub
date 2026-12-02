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
  BillingPeriodDto,
  BillingPeriodQueryDto,
} from '../dto/billing-period.dto';
import { BillingAttempt } from '../../../shared/database/billing-attempt.entity';
import { BillAdjustmentsService } from '../services/bill-adjustments.service';
import { AdjustBillDto } from '../dto/adjust-bill.dto';
import { BillAudit } from '../entities/bill-audit.entity';
import { RecordRefundDto } from '../dto/record-refund.dto';
import { Payment } from '../entities/payment.entity';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { BillingEngineService } from '../services/billing-engine.service';
import { LeaseChargesService } from '../services/lease-charges.service';
import { RecurringLeaseChargeDto } from '../dto/lease-charges.dto';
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
import { RecordPaymentDto } from '../dto/record-payment.dto';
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
@Controller('staff/bills')
export class BillsController {
  constructor(
    private readonly leaseCharges: LeaseChargesService,
    private readonly differences: BillDifferencesService,
    private readonly adjustments: BillAdjustmentsService,
    private readonly billsService: BillsService,
    private readonly billingEngine: BillingEngineService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary:
      '账单列表（服务端分页；按状态/逾期/关键词/公寓/租约筛选，附派生 isOverdue）',
  })
  @ApiOkResponse({ type: PaginatedResponse(Bill) })
  list(@Query() query: ListBillsQueryDto) {
    return this.billsService.list(query);
  }

  @Get('status-counts')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary:
      '账单分段计数（全部/逾期/待收/待核实/已结清，支持关键词/公寓/租约筛选）',
  })
  @ApiOkResponse({ type: BillStatusCountsDto })
  statusCounts(@Query() query: BillStatusCountsQueryDto) {
    return this.billsService.statusCounts(query);
  }

  @Get('lease-groups')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary: '按租约分组的未结账单（按房间视图，服务端分页，逾期分组置顶）',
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

  @Get('current-lease-charges')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW, PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '租约列表的生效周期服务月费' })
  @ApiOkResponse({ type: [RecurringLeaseChargeDto] })
  currentLeaseCharges() {
    return this.leaseCharges.listCurrentCharges();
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

  @Get('billing-periods')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '按交租月份汇总账期；收款与调整直接操作账单' })
  @ApiOkResponse({ type: PaginatedResponse(BillingPeriodDto) })
  billingPeriods(@Query() query: BillingPeriodQueryDto) {
    return this.billsService.billingPeriods(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '账单详情（附派生 isOverdue）' })
  @ApiOkResponse({ type: BillDetailResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  getById(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BillDetailResponseDto> {
    return this.billsService.getById(id);
  }

  @Post(':id/adjustments')
  @RequirePermissions(PERMISSIONS.BILL_ADJUST)
  @ApiOkResponse({ type: Bill })
  adjust(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustBillDto,
    @CurrentUser() user: User,
  ) {
    return this.adjustments.adjust(id, dto, user.id);
  }

  @Post(':id/differences')
  @RequirePermissions(PERMISSIONS.BILL_ADJUST)
  @ApiOperation({
    summary: '已结清账单开具关联补收、减免或退款差额单，原单金额不变',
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
    summary: '批量补录水电读数并计入账单（逐账单独立事务，部分成功）',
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

  @Post(':id/payments')
  @RequirePermissions(PERMISSIONS.PAYMENT_COLLECT)
  @ApiOperation({ summary: '账单收款' })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({
    description: '账单已结清/作废、水电数据待补齐或金额不合法',
  })
  recordPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.paymentsService.recordBillPayment(id, user.id, dto);
  }
}
