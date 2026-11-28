import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { SystemSettingsDto } from './dto/system-settings.dto';
import { UpdateSystemSettingsDto } from './dto/update-system-settings.dto';
import { SystemSettingsService } from './system-settings.service';

@ApiTags('SystemSettings')
@Controller('staff/system-settings')
export class SystemSettingsController {
  constructor(private readonly settings: SystemSettingsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOperation({ summary: '读取全局业务配置' })
  @ApiOkResponse({ type: SystemSettingsDto })
  get() {
    return this.settings.getSystemSettings();
  }

  @Patch()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOperation({ summary: '更新全局业务配置' })
  @ApiOkResponse({ type: SystemSettingsDto })
  update(@Body() dto: UpdateSystemSettingsDto) {
    return this.settings.updateSystemSettings(dto);
  }
}
