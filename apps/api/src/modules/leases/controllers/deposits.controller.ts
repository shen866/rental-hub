import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiOrganizationId } from '../../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../organizations/permissions.constants';
import { ListDepositsQueryDto } from '../dto/list-deposits-query.dto';
import { DepositService } from '../services/deposit.service';

/** 收租客押金台账接口（查看需 deposit:view） */
@ApiTags('Deposits')
@ApiOrganizationId()
@Controller('deposits')
export class DepositsController {
  constructor(private readonly depositService: DepositService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.DEPOSIT_VIEW)
  @ApiOperation({ summary: '收租客押金台账（含流水，可按状态筛选）' })
  list(@OrgId() orgId: string, @Query() query: ListDepositsQueryDto) {
    return this.depositService.listByOrg(orgId, query.status);
  }
}
