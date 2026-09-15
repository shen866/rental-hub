import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { MasterLeaseReadingTaskDto } from '../dto/master-lease-reading-task.dto';
import { MasterMeterService } from '../services/master-meter.service';

/** 总表抄表任务查询（masterMeter，独立路径避免与 staff/master-leases/{id} 路由冲突） */
@ApiTags('MasterMeterReadings')
@Controller('staff/master-meter-readings')
export class MasterMeterReadingTasksController {
  constructor(private readonly masterMeterService: MasterMeterService) {}

  @Get('tasks')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOperation({
    summary:
      '总表抄表任务列表（生效拿房合同 + 最新总表读数 + 抄表任务状态，按紧急程度排序）',
  })
  @ApiOkResponse({ type: PaginatedResponse(MasterLeaseReadingTaskDto) })
  listTasks() {
    return this.masterMeterService.listTasks();
  }
}
