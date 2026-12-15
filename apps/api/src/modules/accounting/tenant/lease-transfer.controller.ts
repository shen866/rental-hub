import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import {
  settlementCashPermissions,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { TransferLeaseResultDto } from './transfer-lease-result.dto';
import { LeaseTransferPlanDto, LeaseTransferPlansService } from '../../leases';
import {
  TransferLeaseDto,
  TransferSettlementPreviewDto,
  TransferSettlementQuoteDto,
} from './transfer-lease.dto';
import { TransferLeaseService } from './transfer-lease.service';

@ApiTags('Leases')
@SessionScope('business')
@Controller('staff/leases')
export class LeaseTransferController {
  constructor(
    private readonly transfers: TransferLeaseService,
    private readonly plans: LeaseTransferPlansService,
  ) {}

  @Post(':id/transfer-plan')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '登记待换房日期和目标房间' })
  @ApiCreatedResponse({ type: LeaseTransferPlanDto })
  schedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() plan: LeaseTransferPlanDto,
  ) {
    return this.plans.schedule(id, plan);
  }

  @Delete(':id/transfer-plan')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '取消待换房计划' })
  @ApiNoContentResponse()
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.cancel(id);
  }

  @Post(':id/transfer/preview')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    summary: '按原房租金、水电、其他费用及应退钥匙押金试算换房净额',
  })
  @ApiOkResponse({ type: TransferSettlementQuoteDto })
  preview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferSettlementPreviewDto,
  ) {
    return this.transfers.preview(id, dto);
  }

  @Post(':id/transfer')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiCreatedResponse({ type: TransferLeaseResultDto })
  transfer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferLeaseDto,
    @CurrentUser() user: User,
  ) {
    return this.transfers.execute(
      id,
      dto,
      user.id,
      settlementCashPermissions(user.role?.permissions),
    );
  }
}
