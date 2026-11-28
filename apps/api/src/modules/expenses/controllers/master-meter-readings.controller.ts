import {
  Body,
  ForbiddenException,
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequireAny } from '../../../common/decorators/require-any-permissions.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CorrectMeterReadingDto } from '../../bills';
import { User } from '../../identity/entities/user.entity';
import {
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { CorrectMasterMeterReadingResultDto } from '../dto/correct-master-meter-reading-result.dto';
import { RecordMasterMeterReadingResultDto } from '../dto/record-master-meter-reading-result.dto';
import { RecordMasterMeterReadingDto } from '../dto/record-master-meter-reading.dto';
import { MasterMeterService } from '../services/master-meter.service';

/** 总表抄表接口（masterMeter.record，挂在拿房合同路径下） */
@ApiTags('MasterMeterReadings')
@Controller('staff/master-leases')
export class MasterMeterReadingsController {
  constructor(private readonly masterMeterService: MasterMeterService) {}

  @Post(':id/meter-readings')
  @RequireAny(PERMISSIONS.MASTER_METER_RECORD, PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '录入总表读数' })
  @ApiCreatedResponse({ type: RecordMasterMeterReadingResultDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  async record(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordMasterMeterReadingDto,
  ) {
    const permissions = user.role?.permissions ?? [];
    const requiresTransitionPermission =
      dto.waterTransition || dto.powerTransition;
    if (
      requiresTransitionPermission &&
      !hasPermission(permissions, PERMISSIONS.METER_TRANSITION_CONFIRM)
    )
      throw new ForbiddenException('需要换表确认权限');
    const result = await this.masterMeterService.record(id, dto);
    return hasPermission(permissions, PERMISSIONS.MASTER_LEASE_VIEW)
      ? result
      : {
          waterReading: result.waterReading,
          powerReading: result.powerReading,
        };
  }

  @Patch('meter-readings/:readingId/correct')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '更正总表读数' })
  @ApiOkResponse({ type: CorrectMasterMeterReadingResultDto })
  @ApiNotFoundResponse({ description: '总表读数或拿房合同不存在' })
  @ApiBadRequestResponse({ description: '读数顺序不合法或该读数不支持更正' })
  correct(
    @Param('readingId', ParseUUIDPipe) readingId: string,
    @CurrentUser() user: User,
    @Body() dto: CorrectMeterReadingDto,
  ) {
    return this.masterMeterService.correct(readingId, dto, user.id);
  }
}
