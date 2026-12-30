import { SystemSettingsService } from '../../setup';
import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { OperatingRecordDeletionService } from '../../rental-properties';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequireAny } from '../../../common/decorators/require-any-permissions.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import {
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { MeterScope } from '../../apartments/entities/meter.entity';
import { CorrectMeterReadingResultDto } from '../dto/correct-meter-reading-result.dto';
import { CorrectMeterReadingDto } from '../dto/correct-meter-reading.dto';
import { ListMeterReadingTasksQueryDto } from '../dto/list-meter-reading-tasks-query.dto';
import { ListMeterReadingsQueryDto } from '../dto/list-meter-readings-query.dto';
import { MeterReadingTaskDto } from '../dto/meter-reading-task.dto';
import { MeterReadingResponseDto } from '../dto/meter-reading-response.dto';
import {
  MeterReadingBatchItemResultDto,
  RecordMeterReadingsBatchDto,
} from '../dto/record-meter-readings-batch.dto';
import { RecordMeterReadingResultDto } from '../dto/record-meter-reading-result.dto';
import { RecordMeterReadingDto } from '../dto/record-meter-reading.dto';
import { MeterReadingsService } from '../services/meter-readings.service';

/** 抄表接口（分表需 bill:view，总表可用 expense:view，录入需 bill:manage） */
@ApiTags('MeterReadings')
@SessionScope('business')
@Controller('staff/meter-readings')
export class MeterReadingsController {
  constructor(
    private readonly meterReadingsService: MeterReadingsService,
    private readonly settings: SystemSettingsService,
    private readonly deletion: OperatingRecordDeletionService,
  ) {}

  @Get()
  @RequireAny(PERMISSIONS.BILL_VIEW, PERMISSIONS.EXPENSE_VIEW)
  @ApiOperation({
    summary: '抄表记录列表（分表需账单查看权限，总表需应付查看权限）',
  })
  @ApiOkResponse({ type: PaginatedResponse(MeterReadingResponseDto) })
  list(@Query() query: ListMeterReadingsQueryDto, @CurrentUser() user: User) {
    const canViewRoomReadings = hasPermission(
      user.role?.permissions ?? [],
      PERMISSIONS.BILL_VIEW,
    );
    const canViewApartmentReadings = hasPermission(
      user.role?.permissions ?? [],
      PERMISSIONS.EXPENSE_VIEW,
    );
    const meterScope =
      canViewRoomReadings && canViewApartmentReadings
        ? query.meterScope
        : canViewRoomReadings
          ? MeterScope.ROOM
          : MeterScope.APARTMENT;
    return this.meterReadingsService.list(
      {
        ...query,
        meterScope,
      },
      query.page,
      query.pageSize,
    );
  }

  @Get('tasks')
  @RequirePermissions(PERMISSIONS.BILL_VIEW)
  @ApiOperation({
    summary:
      '分表抄表任务列表（每个租约的每个应抄月份一条，仅含读数未齐的任务，按紧急程度排序）',
  })
  @ApiOkResponse({ type: PaginatedResponse(MeterReadingTaskDto) })
  async listTasks(@Query() query: ListMeterReadingTasksQueryDto) {
    if (query.reminderWindow === 'apartment')
      query.upcomingDays = (
        await this.settings.getSystemSettings()
      ).meterReadingReminderDays;
    return this.meterReadingsService.listTasks(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.METER_RECORD)
  @ApiOperation({ summary: '录入抄表读数' })
  @ApiCreatedResponse({ type: RecordMeterReadingResultDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  @ApiBadRequestResponse({ description: '本期读数不能小于上期读数' })
  record(@Body() dto: RecordMeterReadingDto, @CurrentUser() user: User) {
    return this.meterReadingsService.record({
      ...dto,
      operatorPermissions: user.role?.permissions ?? [],
    });
  }

  @Post('batch')
  @RequirePermissions(PERMISSIONS.METER_RECORD)
  @ApiOperation({ summary: '批量录入抄表读数（逐房间独立事务，部分成功）' })
  @ApiCreatedResponse({ type: [MeterReadingBatchItemResultDto] })
  recordBatch(
    @Body() dto: RecordMeterReadingsBatchDto,
    @CurrentUser() user: User,
  ) {
    return this.meterReadingsService.recordBatch(
      dto,
      user.role?.permissions ?? [],
    );
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.BILL_ADJUST)
  @ApiOperation({
    summary:
      '更正房间分表读数（限改读数/抄表日期，原因必填留痕，并重算受影响账单）',
  })
  @ApiOkResponse({ type: CorrectMeterReadingResultDto })
  @ApiNotFoundResponse({ description: '抄表读数不存在' })
  @ApiBadRequestResponse({
    description: '同日已有读数、前后读数顺序不合法，或该读数不支持更正',
  })
  correct(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: CorrectMeterReadingDto,
  ) {
    return this.meterReadingsService.correct(id, dto, user.id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '删除尚未被后续记录使用的最新读数' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiConflictResponse({ description: '读数已用于出账、结算、交接或后续抄表' })
  @ApiNotFoundResponse({ description: '抄表读数不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.removeMeterReading(id, user.id);
    return { success: true };
  }
}
