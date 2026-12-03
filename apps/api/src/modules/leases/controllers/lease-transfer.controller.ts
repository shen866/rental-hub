import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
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
import { TransferLeaseResultDto } from '../dto/transfer-lease-result.dto';
import {
  TransferLeaseDto,
  TransferSettlementPreviewDto,
  TransferSettlementQuoteDto,
} from '../dto/transfer-lease.dto';
import { TransferLeaseService } from '../services/transfer-lease.service';

@ApiTags('Leases')
@Controller('staff/leases')
export class LeaseTransferController {
  constructor(private readonly transfers: TransferLeaseService) {}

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
