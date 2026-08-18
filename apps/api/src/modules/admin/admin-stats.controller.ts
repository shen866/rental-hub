import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireSystemPermission } from '../../common/decorators/require-system-permission.decorator';
import { SYSTEM_PERMISSIONS } from '../../common/system-permissions';
import { AdminStatsService } from './admin-stats.service';

/** 平台用量统计接口 */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin/stats')
export class AdminStatsController {
  constructor(private readonly adminStatsService: AdminStatsService) {}

  @Get('overview')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW)
  @ApiOperation({ summary: '平台用量总览（组织/用户总量 + 各组织聚合）' })
  getOverview() {
    return this.adminStatsService.getOverview();
  }
}
