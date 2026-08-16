import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiOrganizationId } from '../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import {
  ApartmentPeriodResultDto,
  LedgerOverviewResponseDto,
} from './dto/ledger-response.dto';
import { LedgerService } from './ledger.service';

/** 经营概览接口（只读，需 ledger:view） */
@ApiTags('Ledger')
@ApiOrganizationId()
@Controller('ledger')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get('overview')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW)
  @ApiOperation({ summary: '组织级经营概览（账期 YYYY-MM）' })
  @ApiOkResponse({ type: LedgerOverviewResponseDto })
  overview(@OrgId() orgId: string, @Query('period') period: string) {
    return this.ledgerService.overview(orgId, period);
  }

  @Get('apartments/:id')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW)
  @ApiOperation({ summary: '单公寓账期对账（毛利/水电差价/空置成本）' })
  @ApiOkResponse({ type: ApartmentPeriodResultDto })
  apartmentPeriod(
    @OrgId() orgId: string,
    @Param('id') id: string,
    @Query('period') period: string,
  ) {
    return this.ledgerService.apartmentPeriod(orgId, id, period);
  }
}
