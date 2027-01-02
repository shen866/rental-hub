import { FlowResultDto, FlowQueryDto } from './dto/flow.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/entities/user.entity';
import {
  OperatingRoomDto,
  EvidenceDto,
  MonthlyJournalDto,
} from './dto/ledger-response.dto';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import {
  Controller,
  Header,
  ParseUUIDPipe,
  Get,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiProduces,
} from '@nestjs/swagger';
import { RequireAny } from '../../common/decorators/require-any-permissions.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import {
  OperatingCashDto,
  OperatingCashQueryDto,
  ApartmentPeriodResultDto,
  LedgerOverviewResponseDto,
} from './dto/ledger-response.dto';
import { LedgerService } from './ledger.service';

/** 经营概览和收支流水按各自权限读取 */
@ApiTags('Ledger')
@SessionScope('business')
@Controller('staff/ledger')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}
  @Get('operating-rooms')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW, PERMISSIONS.REPORT_ROOMS)
  @ApiOkResponse({ type: [OperatingRoomDto] })
  operatingRooms(@CurrentUser() user: User) {
    return this.ledgerService.operatingRooms(user.role?.permissions ?? []);
  }
  @Get('evidence/:kind/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW, PERMISSIONS.REPORT_EVIDENCE)
  @ApiOkResponse({ type: EvidenceDto })
  evidence(
    @Param('kind') kind: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return this.ledgerService.evidence(kind, id, user.role?.permissions ?? []);
  }
  @Get('flows')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOkResponse({ type: FlowResultDto })
  flows(@Query() query: FlowQueryDto, @CurrentUser() user: User) {
    return this.ledgerService.flows(query, user.role?.permissions ?? []);
  }

  @Get('journal')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW)
  @ApiOperation({ summary: '本月经营对账和授权单据来源' })
  @ApiOkResponse({ type: MonthlyJournalDto })
  journal(@Query('period') period: string, @CurrentUser() user: User) {
    return this.ledgerService.journal(period, user.role?.permissions ?? []);
  }

  @Get('journal/export')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW, PERMISSIONS.DATA_EXPORT)
  @ApiOperation({ summary: '重新校验导出权限并获取当月对账快照' })
  @ApiOkResponse({ type: MonthlyJournalDto })
  exportJournal(@Query('period') period: string, @CurrentUser() user: User) {
    return this.ledgerService.journal(period, user.role?.permissions ?? []);
  }

  @Get('overview')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW)
  @ApiOperation({ summary: '经营概览（账期 YYYY-MM）' })
  @ApiOkResponse({ type: LedgerOverviewResponseDto })
  overview(@Query('period') period: string) {
    return this.ledgerService.overview(period);
  }

  @Get('cash')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW)
  @ApiOperation({ summary: '本公寓脱敏经营流水，押金单列不计入' })
  @ApiOkResponse({ type: PaginatedResponse(OperatingCashDto) })
  cash(@Query() query: OperatingCashQueryDto) {
    return this.ledgerService.cash(query);
  }

  @Get('cash/export')
  @RequirePermissions(PERMISSIONS.LEDGER_VIEW, PERMISSIONS.DATA_EXPORT)
  @ApiOperation({ summary: '导出本公寓整月经营流水，不含押金' })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    content: { 'text/csv': { schema: { type: 'string', format: 'binary' } } },
  })
  async exportCash(@Query('period') period: string, @Res() res: Response) {
    const csv = await this.ledgerService.exportCash(period);
    res
      .set('Cache-Control', 'no-store')
      .attachment('operating-cash-' + period + '.csv')
      .type('text/csv')
      .send(csv);
  }

  @Get('rooms/:id')
  @RequireAny(PERMISSIONS.ROOM_VIEW, PERMISSIONS.REPORT_ROOMS)
  @Header('Cache-Control', 'no-store')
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
