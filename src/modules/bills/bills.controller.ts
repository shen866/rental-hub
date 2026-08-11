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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { User } from '../users/entities/user.entity';
import { BillingEngineService } from './billing-engine.service';
import { BillsService } from './bills.service';
import { GenerateBillsDto } from './dto/generate-bills.dto';
import { ListBillsQueryDto } from './dto/list-bills-query.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';
import { UtilityReadingDto } from './dto/utility-reading.dto';
import { BillCategory } from './entities/bill-item.entity';
import { PaymentsService } from './payments.service';

/** 账单接口（查看需 bill:view，操作需 bill:manage） */
@Controller('bills')
export class BillsController {
  constructor(
    private readonly billsService: BillsService,
    private readonly billingEngine: BillingEngineService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  list(@OrgId() orgId: string, @Query() query: ListBillsQueryDto) {
    return this.billsService.list(orgId, query.status);
  }

  @Post('generate')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  generate(@OrgId() orgId: string, @Body() dto: GenerateBillsDto) {
    return this.billingEngine.generateBills(orgId, {
      leaseId: dto.leaseId,
      today: dto.today ? new Date(dto.today) : undefined,
    });
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.billsService.getById(orgId, id);
  }

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  void(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.billsService.void(orgId, id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.billsService.remove(orgId, id);
    return { success: true };
  }

  @Post(':id/utility-reading')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  applyUtilityReading(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UtilityReadingDto,
  ) {
    return this.billingEngine.applyUtilityReadingToBill(orgId, id, dto);
  }

  @Post(':id/retry-billing')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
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
  recordPayment(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.paymentsService.recordBillPayment(orgId, id, user.id, dto);
  }
}
