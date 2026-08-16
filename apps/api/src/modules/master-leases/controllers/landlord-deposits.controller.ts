import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiOrganizationId } from '../../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../organizations/permissions.constants';
import { ListLandlordDepositsQueryDto } from '../dto/list-landlord-deposits-query.dto';
import { LandlordDepositService } from '../services/landlord-deposit.service';

/** 付房东押金台账接口（查看需 master_lease:view） */
@ApiTags('LandlordDeposits')
@ApiOrganizationId()
@Controller('landlord-deposits')
export class LandlordDepositsController {
  constructor(
    private readonly landlordDepositService: LandlordDepositService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '付房东押金台账（含流水，可按状态筛选）' })
  list(@OrgId() orgId: string, @Query() query: ListLandlordDepositsQueryDto) {
    return this.landlordDepositService.listByOrg(orgId, query.status);
  }
}
