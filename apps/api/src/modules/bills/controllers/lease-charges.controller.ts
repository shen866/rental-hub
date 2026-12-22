import { DepositTransactionType } from '../../deposit-accounts/entities/deposit-transaction.entity';
import { RoomDepositsService } from '../services/room-deposits.service';
import {
  RoomDepositInputDto,
  RoomDepositSummaryDto,
} from '../dto/room-deposit.dto';
import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import { RequireAny } from '../../../common/decorators/require-any-permissions.decorator';
import {
  ForbiddenException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { User } from '../../identity/entities/user.entity';
import {
  PERMISSIONS,
  settlementCashPermissions,
  hasPermission,
} from '../../identity/permissions.constants';
import { KeyRecord } from '../../leases/entities/key-record.entity';
import { LeaseCharge } from '../entities/lease-charge.entity';
import { Bill } from '../entities/bill.entity';
import {
  ChangeLeaseChargePriceDto,
  CreateLeaseChargeDto,
  CreateIncidentalFeeDto,
  IssueKeysDto,
  ReturnKeysDto,
  StopLeaseChargeDto,
  LeaseChargesSummaryDto,
} from '../dto/lease-charges.dto';
import { LeaseChargesService } from '../services/lease-charges.service';

@ApiTags('LeaseCharges')
@SessionScope('business')
@Controller('staff/leases/:leaseId/charges')
export class LeaseChargesController {
  constructor(
    private readonly service: LeaseChargesService,
    private readonly deposits: RoomDepositsService,
  ) {}
  @Get('deposit')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW, PERMISSIONS.BILL_VIEW)
  @ApiOkResponse({ type: RoomDepositSummaryDto })
  async deposit(
    @Param('leaseId', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    const summary = await this.deposits.summary(id);
    if (hasPermission(user.role?.permissions ?? [], PERMISSIONS.DEPOSIT_VIEW))
      return summary;
    return {
      monthlyRent: summary.monthlyRent,
      totalDueAmount: summary.totalDueAmount,
    };
  }
  /** 按实际资金方向授权，抵扣也会减少持有押金。 */
  @Post('deposit')
  @RequirePermissions(
    PERMISSIONS.LEASE_MANAGE,
    PERMISSIONS.BILL_MANAGE,
    PERMISSIONS.DEPOSIT_VIEW,
  )
  @ApiCreatedResponse({ type: SuccessResponseDto })
  manageDeposit(
    @Param('leaseId', ParseUUIDPipe) id: string,
    @Body() dto: RoomDepositInputDto,
    @CurrentUser() user: User,
  ) {
    const permissions = settlementCashPermissions(user.role?.permissions);
    if (
      !(dto.type === DepositTransactionType.CHARGE
        ? permissions.canCollect
        : permissions.canRefund)
    )
      throw new ForbiddenException('无押金收退权限');
    return this.deposits.post(id, dto, user.id);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW, PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '租约关联服务及钥匙交付记录' })
  @ApiOkResponse({ type: LeaseChargesSummaryDto })
  summary(@Param('leaseId', ParseUUIDPipe) leaseId: string) {
    return this.service.summary(leaseId);
  }

  @Post('recurring')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiCreatedResponse({ type: LeaseCharge })
  create(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Body() dto: CreateLeaseChargeDto,
  ) {
    return this.service.create(leaseId, dto);
  }

  @Delete('recurring/:id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '删除尚未出账的合同外服务' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiConflictResponse({ description: '此服务已经出账' })
  @ApiNotFoundResponse({ description: '租约或合同外服务不存在' })
  async remove(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.service.remove(leaseId, id, user.id);
    return { success: true };
  }

  @Post('recurring/:id/stop')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiCreatedResponse({ type: LeaseCharge })
  stop(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StopLeaseChargeDto,
  ) {
    return this.service.stop(leaseId, id, dto.stopDate);
  }

  @Post('recurring/:id/price')
  @RequireAny(PERMISSIONS.BILL_MANAGE, PERMISSIONS.BILL_ADJUST)
  @ApiCreatedResponse({ type: LeaseCharge })
  changePrice(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeLeaseChargePriceDto,
  ) {
    return this.service.changePrice(leaseId, id, dto.monthlyAmount);
  }

  @Post('incidental')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiCreatedResponse({ type: Bill })
  incidental(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Body() dto: CreateIncidentalFeeDto,
    @CurrentUser() user: User,
  ) {
    if (
      !dto.deferred &&
      !settlementCashPermissions(user.role?.permissions).canCollect
    )
      throw new ForbiddenException('无收款权限');
    return this.service.incidental(leaseId, dto, user.id);
  }

  @Post('keys')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.BILL_MANAGE)
  @ApiCreatedResponse({ type: KeyRecord })
  issue(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Body() dto: IssueKeysDto,
    @CurrentUser() user: User,
  ) {
    if (
      dto.amount > 0 &&
      !settlementCashPermissions(user.role?.permissions).canCollect
    )
      throw new ForbiddenException('无钥匙押金收退权限');
    return this.service.issue(leaseId, dto, user.id);
  }

  @Post('keys/return')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.BILL_MANAGE)
  @ApiCreatedResponse({ type: KeyRecord })
  returnKeys(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Body() dto: ReturnKeysDto,
    @CurrentUser() user: User,
  ) {
    if (
      dto.amount > 0 &&
      !settlementCashPermissions(user.role?.permissions).canRefund
    )
      throw new ForbiddenException('无钥匙押金收退权限');
    return this.service.returnKeys(leaseId, dto, user.id);
  }
}
