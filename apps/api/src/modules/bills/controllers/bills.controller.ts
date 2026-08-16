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
import { ApiOrganizationId } from '../../../common/decorators/api-organization-id.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgId } from '../../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import { PERMISSIONS } from '../../organizations/permissions.constants';
import { User } from '../../users/entities/user.entity';
import { BillingEngineService } from '../services/billing-engine.service';
import { BillsService } from '../services/bills.service';
import { GenerateBillsResultDto } from '../dto/generate-bills-result.dto';
import { GenerateBillsDto } from '../dto/generate-bills.dto';
import { ListBillsQueryDto } from '../dto/list-bills-query.dto';
import { RecordPaymentDto } from '../dto/record-payment.dto';
import { UtilityReadingDto } from '../dto/utility-reading.dto';
import { WriteOffBillDto } from '../dto/write-off-bill.dto';
import { BillCategory } from '../entities/bill-item.entity';
import { BillResponseDto, VoidBillResponseDto } from '../dto/bill-response.dto';
import { PaymentsService } from '../services/payments.service';

/** 账单接口（查看需 bill:view，操作需 bill:manage） */
@ApiTags('Bills')
@ApiOrganizationId()
@Controller('bills')
export class BillsController {
  constructor(
    private readonly billsService: BillsService,
    private readonly billingEngine: BillingEngineService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '账单列表（可按状态筛选）' })
  list(@OrgId() orgId: string, @Query() query: ListBillsQueryDto) {
    return this.billsService.list(orgId, query.status);
  }

  @Post('generate')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '按租约生成到期账单' })
  @ApiCreatedResponse({ type: GenerateBillsResultDto })
  generate(@OrgId() orgId: string, @Body() dto: GenerateBillsDto) {
    return this.billingEngine.generateBills(orgId, {
      leaseId: dto.leaseId,
      today: dto.today ? new Date(dto.today) : undefined,
    });
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '账单详情' })
  @ApiNotFoundResponse({ description: '账单不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.billsService.getById(orgId, id);
  }

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '作废账单' })
  @ApiCreatedResponse({ type: VoidBillResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '当前账单状态不允许此操作' })
  void(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.billsService.void(orgId, id);
  }

  @Post(':id/write-off')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '核销账单（确认收不回的尾账转 WRITTEN_OFF）' })
  @ApiCreatedResponse({ type: BillResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '当前账单状态不允许核销' })
  writeOff(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WriteOffBillDto,
  ) {
    return this.billsService.writeOff(orgId, id, dto.note);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '删除账单' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '当前账单状态不允许此操作' })
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.billsService.remove(orgId, id);
    return { success: true };
  }

  @Post(':id/utility-reading')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '录入水电读数并计入账单' })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({ description: '账单缺少水电项目或读数不合法' })
  applyUtilityReading(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UtilityReadingDto,
  ) {
    return this.billingEngine.applyUtilityReadingToBill(orgId, id, dto);
  }

  @Post(':id/retry-billing')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '水电账单重新出账' })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({
    description: '仅包含水电项目的账单需要重新出账',
  })
  async retryBilling(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const bill = await this.billsService.getById(orgId, id);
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
    return this.billingEngine.retryBillBilling(orgId, id);
  }

  @Post(':id/payments')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '账单收款' })
  @ApiNotFoundResponse({ description: '账单不存在' })
  @ApiBadRequestResponse({
    description: '账单已结清/作废、水电数据待补齐或金额不合法',
  })
  recordPayment(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.paymentsService.recordBillPayment(orgId, id, user.id, dto);
  }
}
