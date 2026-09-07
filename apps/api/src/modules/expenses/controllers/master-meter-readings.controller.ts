import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../identity/permissions.constants';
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
}
