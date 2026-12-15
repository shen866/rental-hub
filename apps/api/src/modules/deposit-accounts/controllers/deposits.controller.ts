import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { ListDepositsQueryDto } from '../dto/list-deposits-query.dto';
import { Deposit } from '../entities/deposit.entity';
import { DepositService } from '../services/deposit.service';

@ApiTags('Deposits')
@SessionScope('business')
@Controller('staff/deposits')
export class DepositsController {
  constructor(private readonly depositService: DepositService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.DEPOSIT_VIEW)
  @ApiOperation({
    summary: '收租客押金台账（服务端分页，含流水，可按状态筛选）',
  })
  @ApiOkResponse({ type: PaginatedResponse(Deposit) })
  list(@Query() query: ListDepositsQueryDto) {
    return this.depositService.list(query);
  }
}
