import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { ListMeterReadingsQueryDto } from './dto/list-meter-readings-query.dto';
import { RecordMeterReadingDto } from './dto/record-meter-reading.dto';
import { MeterReadingsService } from './meter-readings.service';

/** 抄表接口（查看需 bill:view，录入需 bill:manage） */
@Controller('meter-readings')
export class MeterReadingsController {
  constructor(private readonly meterReadingsService: MeterReadingsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  list(@OrgId() orgId: string, @Query() query: ListMeterReadingsQueryDto) {
    return this.meterReadingsService.list(orgId, query);
  }

  @Get('rooms')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  listRooms(@OrgId() orgId: string) {
    return this.meterReadingsService.listRooms(orgId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  record(@OrgId() orgId: string, @Body() dto: RecordMeterReadingDto) {
    return this.meterReadingsService.record(orgId, dto);
  }
}
