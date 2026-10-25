import {
  Body,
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
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CorrectMeterReadingDto } from '../../bills';
import { User } from '../../identity/entities/user.entity';
import { PERMISSIONS } from '../../identity/permissions.constants';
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
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '录入总表读数并回写应付水电（PENDING→UNPAID）' })
  @ApiCreatedResponse({ type: RecordMasterMeterReadingResultDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  record(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordMasterMeterReadingDto,
  ) {
    return this.masterMeterService.record(id, dto);
  }

  @Patch('meter-readings/:readingId/correct')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiOperation({ summary: '更正总表读数、重算应付并追回多付差额' })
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
