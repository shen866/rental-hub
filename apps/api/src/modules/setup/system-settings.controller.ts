import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { SystemSettingsDto } from './dto/system-settings.dto';
import { UpdateSystemSettingsDto } from './dto/update-system-settings.dto';
import { SetupService } from './setup.service';

@ApiTags('SystemSettings')
@Controller('staff/system-settings')
export class SystemSettingsController {
  constructor(private readonly setup: SetupService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '读取全局业务配置' })
  @ApiOkResponse({ type: SystemSettingsDto })
  get() {
    return this.setup.getSystemSettings();
  }

  @Patch()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '更新全局业务配置' })
  @ApiOkResponse({ type: SystemSettingsDto })
  update(@Body() dto: UpdateSystemSettingsDto) {
    return this.setup.updateSystemSettings(dto);
  }
}
