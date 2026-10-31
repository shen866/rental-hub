import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import {
  ApartmentPeriodResultDto,
  LedgerOverviewResponseDto,
} from './dto/ledger-response.dto';
import { LedgerService } from './ledger.service';

/** 经营概览接口（只读，需 ledger:view） */
@ApiTags('Ledger')
@Controller('staff/ledger')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get('overview')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW)
  @ApiOperation({ summary: '经营概览（账期 YYYY-MM）' })
  @ApiOkResponse({ type: LedgerOverviewResponseDto })
  overview(@Query('period') period: string) {
    return this.ledgerService.overview(period);
  }

  @Get('rooms/:id')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW)
  @ApiOperation({ summary: '单元账期经营下钻' })
  @ApiOkResponse({ type: ApartmentPeriodResultDto })
  roomPeriod(@Param('id') id: string, @Query('period') period: string) {
    return this.ledgerService.roomPeriod(id, period);
  }

  @Get('apartments/:id')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW)
  @ApiOperation({ summary: '单公寓账期对账（毛利/水电差价/空置成本）' })
  @ApiOkResponse({ type: ApartmentPeriodResultDto })
  apartmentPeriod(@Param('id') id: string, @Query('period') period: string) {
    return this.ledgerService.apartmentPeriod(id, period);
  }
}
