import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireSystemPermission } from '../../common/decorators/require-system-permission.decorator';
import { SYSTEM_PERMISSIONS } from '../../common/system-permissions';
import { AdminPresetRolesService } from './admin-preset-roles.service';
import { UpdatePresetRoleDto } from './dto/update-preset-role.dto';

/** 系统预置组织角色的平台管理接口 */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin/preset-roles')
export class AdminPresetRolesController {
  constructor(
    private readonly adminPresetRolesService: AdminPresetRolesService,
  ) {}

  @Get()
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_ROLE_MANAGE)
  @ApiOperation({ summary: '系统预置角色列表' })
  listPresetRoles() {
    return this.adminPresetRolesService.listPresetRoles();
  }

  @Patch(':id')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_ROLE_MANAGE)
  @ApiOperation({ summary: '更新预置角色的名称/描述/权限' })
  @ApiNotFoundResponse({ description: '预设角色不存在' })
  @ApiBadRequestResponse({ description: 'owner 角色必须保留全部权限' })
  updatePresetRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePresetRoleDto,
  ) {
    return this.adminPresetRolesService.updatePresetRole(id, dto);
  }
}
