import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import {
  settlementCashPermissions,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { TransferLeaseResultDto } from '../dto/transfer-lease-result.dto';
import { TransferLeaseDto } from '../dto/transfer-lease.dto';
import { TransferLeaseService } from '../services/transfer-lease.service';

@ApiTags('Leases')
@Controller('staff/leases')
export class LeaseTransferController {
  constructor(private readonly transfers: TransferLeaseService) {}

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
