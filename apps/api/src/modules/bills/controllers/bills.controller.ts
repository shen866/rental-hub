import { RecordRefundDto } from '../dto/record-refund.dto';
import { Payment } from '../entities/payment.entity';
import {
  BadRequestException,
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
import { BillingEngineService } from '../services/billing-engine.service';
import { BillsService } from '../services/bills.service';
import { GenerateBillsResultDto } from '../dto/generate-bills-result.dto';
import { GenerateBillsDto } from '../dto/generate-bills.dto';
import { ListBillsQueryDto } from '../dto/list-bills-query.dto';
import { OverdueSummaryResponseDto } from '../dto/overdue-summary-response.dto';
import { RecordPaymentDto } from '../dto/record-payment.dto';
import { UtilityReadingDto } from '../dto/utility-reading.dto';
import { WriteOffBillDto } from '../dto/write-off-bill.dto';
import { BillCategory } from '../entities/bill-item.entity';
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
    private readonly billsService: BillsService,
    private readonly billingEngine: BillingEngineService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary: '账单列表（可按状态筛选、仅看逾期，附派生 isOverdue）',
  })
  @ApiOkResponse({ type: PaginatedResponse(Bill) })
  list(@Query() query: ListBillsQueryDto) {
    return this.billsService.list(
      query.status,
      query.overdue,
      query.page,
      query.pageSize,
    );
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

  @Post('generate')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '按租约生成到期账单' })
  @ApiCreatedResponse({ type: GenerateBillsResultDto })
  generate(@Body() dto: GenerateBillsDto) {
    return this.billingEngine.generateBills({
      leaseId: dto.leaseId,
      today: dto.today ? new Date(dto.today) : undefined,
    });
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

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '作废账单' })
  @ApiCreatedResponse({ type: VoidBillResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '当前账单状态不允许此操作' })
  void(@Param('id', ParseUUIDPipe) id: string) {
    return this.billsService.void(id);
  }

  @Post(':id/write-off')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '核销账单（确认收不回的尾账转 WRITTEN_OFF）' })
  @ApiCreatedResponse({ type: BillResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '当前账单状态不允许核销' })
  writeOff(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WriteOffBillDto,
  ) {
    return this.billsService.writeOff(id, dto.note);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '删除账单' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '当前账单状态不允许此操作' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.billsService.remove(id);
    return { success: true };
  }

  @Post(':id/utility-reading')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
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
    const bill = await this.billsService.getById(id);
    const hasUtilityItems =
      bill.items.some(
        (item) =>
          item.category === BillCategory.UTILITY && item.name === '水费',
      ) &&
      bill.items.some(
        (item) =>
          item.category === BillCategory.UTILITY && item.name === '电费',
      );
    if (!hasUtilityItems)
      throw new BadRequestException('仅包含水电项目的账单需要重新出账');
    return this.billingEngine.retryBillBilling(id);
  }

  @Post(':id/refunds')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({
    summary: '结算账单退付登记（净退付额的实际退付，不发起转账）',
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
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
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
