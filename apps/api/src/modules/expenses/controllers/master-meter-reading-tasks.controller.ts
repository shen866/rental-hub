import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireAny } from '../../../common/decorators/require-any-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { ListMasterMeterReadingTasksQueryDto } from '../dto/list-master-meter-reading-tasks-query.dto';
import { MasterLeaseReadingTaskDto } from '../dto/master-lease-reading-task.dto';
import { MasterMeterService } from '../services/master-meter.service';

/** 总表抄表任务查询（masterMeter，独立路径避免与 staff/master-leases/{id} 路由冲突） */
@ApiTags('MasterMeterReadings')
@Controller('staff/master-meter-readings')
export class MasterMeterReadingTasksController {
  constructor(private readonly masterMeterService: MasterMeterService) {}

  @Get('tasks')
  @RequireAny(PERMISSIONS.MASTER_METER_RECORD, PERMISSIONS.EXPENSE_VIEW)
  @ApiOperation({
    summary:
      '总表抄表任务列表（每个拿房合同的每个应抄月份一条，仅含读数未齐的任务，按紧急程度排序）',
  })
  @ApiOkResponse({ type: PaginatedResponse(MasterLeaseReadingTaskDto) })
  listTasks(@Query() query: ListMasterMeterReadingTasksQueryDto) {
    return this.masterMeterService.listTasks(query);
  }
}
