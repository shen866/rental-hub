import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireSystemPermission } from '../../common/decorators/require-system-permission.decorator';
import { SYSTEM_PERMISSIONS } from '../../common/system-permissions';
import { UpsertSystemConfigDto } from './dto/upsert-system-config.dto';
import { SystemConfigsService } from './system-configs.service';

/** 系统级配置接口 */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin/configs')
export class AdminConfigsController {
  constructor(private readonly systemConfigsService: SystemConfigsService) {}

  @Get()
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_CONFIG_MANAGE)
  @ApiOperation({ summary: '全部系统配置项' })
  listConfigs() {
    return this.systemConfigsService.listConfigs();
  }

  @Put(':key')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_CONFIG_MANAGE)
  @ApiOperation({ summary: '设置配置项（不存在则创建）' })
  upsertConfig(@Param('key') key: string, @Body() dto: UpsertSystemConfigDto) {
    return this.systemConfigsService.upsertConfig(key, dto);
  }
}
