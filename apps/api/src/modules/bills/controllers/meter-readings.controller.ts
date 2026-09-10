import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { ListMeterReadingRoomsQueryDto } from '../dto/list-meter-reading-rooms-query.dto';
import { ListMeterReadingsQueryDto } from '../dto/list-meter-readings-query.dto';
import { MeterReadingRoomDto } from '../dto/meter-reading-room.dto';
import {
  MeterReadingBatchItemResultDto,
  RecordMeterReadingsBatchDto,
} from '../dto/record-meter-readings-batch.dto';
import { RecordMeterReadingResultDto } from '../dto/record-meter-reading-result.dto';
import { RecordMeterReadingDto } from '../dto/record-meter-reading.dto';
import { MeterReading } from '../entities/meter-reading.entity';
import { MeterReadingsService } from '../services/meter-readings.service';

/** 抄表接口（查看需 bill:view，录入需 bill:manage） */
@ApiTags('MeterReadings')
@Controller('staff/meter-readings')
export class MeterReadingsController {
  constructor(private readonly meterReadingsService: MeterReadingsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({ summary: '抄表记录列表' })
  @ApiOkResponse({ type: PaginatedResponse(MeterReading) })
  list(@Query() query: ListMeterReadingsQueryDto) {
    return this.meterReadingsService.list(query, query.page, query.pageSize);
  }

  @Get('rooms')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary: '可抄表房间列表（服务端分页，可按公寓/房间号筛选）',
  })
  @ApiOkResponse({ type: PaginatedResponse(MeterReadingRoomDto) })
  listRooms(@Query() query: ListMeterReadingRoomsQueryDto) {
    return this.meterReadingsService.listRooms(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '录入抄表读数' })
  @ApiCreatedResponse({ type: RecordMeterReadingResultDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  @ApiBadRequestResponse({ description: '本期读数不能小于上期读数' })
  record(@Body() dto: RecordMeterReadingDto) {
    return this.meterReadingsService.record(dto);
  }

  @Post('batch')
  @RequirePermissions(PERMISSIONS.BILL_MANAGE)
  @ApiOperation({ summary: '批量录入抄表读数（逐房间独立事务，部分成功）' })
  @ApiCreatedResponse({ type: [MeterReadingBatchItemResultDto] })
  recordBatch(@Body() dto: RecordMeterReadingsBatchDto) {
    return this.meterReadingsService.recordBatch(dto);
  }
}
