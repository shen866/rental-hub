import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { ListLandlordDepositsQueryDto } from '../dto/list-landlord-deposits-query.dto';
import { LandlordDeposit } from '../entities/landlord-deposit.entity';
import { LandlordDepositService } from '../services/landlord-deposit.service';

/** 付房东押金台账接口（查看需 master_lease:view） */
@ApiTags('LandlordDeposits')
@SessionScope('business')
@Controller('staff/landlord-deposits')
export class LandlordDepositsController {
  constructor(
    private readonly landlordDepositService: LandlordDepositService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({
    summary: '付房东押金台账（服务端分页，含流水，可按状态筛选）',
  })
  @ApiOkResponse({ type: PaginatedResponse(LandlordDeposit) })
  list(@Query() query: ListLandlordDepositsQueryDto) {
    return this.landlordDepositService.list(query);
  }
}
