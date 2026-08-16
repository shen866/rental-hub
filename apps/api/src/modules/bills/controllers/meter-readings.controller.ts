import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../organizations/permissions.constants';
import { ListMeterReadingsQueryDto } from '../dto/list-meter-readings-query.dto';
import { MeterReadingRoomDto } from '../dto/meter-reading-room.dto';
import { RecordMeterReadingResultDto } from '../dto/record-meter-reading-result.dto';
import { RecordMeterReadingDto } from '../dto/record-meter-reading.dto';
import { MeterReadingsService } from '../services/meter-readings.service';

/** 抄表接口（查看需 bill:view，录入需 bill:manage） */
@ApiTags('MeterReadings')
@ApiOrganizationId()
@Controller('meter-readings')
export class MeterReadingsController {
  constructor(private readonly meterReadingsService: MeterReadingsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '抄表记录列表' })
  list(@OrgId() orgId: string, @Query() query: ListMeterReadingsQueryDto) {
    return this.meterReadingsService.list(orgId, query);
  }

  @Get('rooms')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '可抄表房间列表' })
  @ApiOkResponse({ type: [MeterReadingRoomDto] })
  listRooms(@OrgId() orgId: string) {
    return this.meterReadingsService.listRooms(orgId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '录入抄表读数' })
  @ApiCreatedResponse({ type: RecordMeterReadingResultDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  @ApiBadRequestResponse({ description: '本期读数不能小于上期读数' })
  record(@OrgId() orgId: string, @Body() dto: RecordMeterReadingDto) {
    return this.meterReadingsService.record(orgId, dto);
  }
}
