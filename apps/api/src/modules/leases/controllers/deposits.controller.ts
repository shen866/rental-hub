import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { ListDepositsQueryDto } from '../dto/list-deposits-query.dto';
import { DepositService } from '../services/deposit.service';

@ApiTags('Deposits')
@Controller('staff/deposits')
export class DepositsController {
  constructor(private readonly depositService: DepositService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.DEPOSIT_VIEW)
  @ApiOperation({ summary: '收租客押金台账（含流水，可按状态筛选）' })
  list(@Query() query: ListDepositsQueryDto) {
    return this.depositService.list(query.status);
  }
}
