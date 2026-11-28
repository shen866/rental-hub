import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtension,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireAny } from '../../common/decorators/require-any-permissions.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { RepairRolePermissionsDto } from './dto/repair-role-permissions.dto';
import { RolePermissionHistory } from './entities/role-permission-history.entity';
import { User } from './entities/user.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import { ListRolesQueryDto } from './dto/list-roles-query.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { Role } from './entities/role.entity';
import { PERMISSIONS, permissionRequirements } from './permissions.constants';
import { RolesService } from './roles.service';

/** 角色管理接口（独立部署，全局角色） */
@ApiTags('Roles')
@ApiBearerAuth()
@Controller('staff/roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequireAny(PERMISSIONS.USER_MANAGE, PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({
    summary: '角色列表（系统预置 + 自定义，服务端分页，可按名称/编码搜索）',
  })
  @ApiOkResponse({ type: PaginatedResponse(Role) })
  listRoles(@Query() query: ListRolesQueryDto) {
    return this.rolesService.listRoles(query);
  }

  @Get('permissions')
  @ApiExtension('x-permission-requirements', permissionRequirements)
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOkResponse({ type: String, isArray: true })
  permissionCatalog(): string[] {
    return this.rolesService.permissionCatalog();
  }

  @Get('invalid-permissions')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOkResponse({ type: [Role] })
  invalidPermissions() {
    return this.rolesService.invalidPermissions();
  }

  @Post(':id/repair-permissions')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  repairPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RepairRolePermissionsDto,
    @CurrentUser() user: User,
  ) {
    return this.rolesService.repairPermissions(id, input, user.id);
  }

  @Get(':id/permission-history')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOkResponse({ type: [RolePermissionHistory] })
  permissionHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.rolesService.permissionHistory(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '创建自定义角色' })
  createRole(@Body() dto: CreateRoleDto, @CurrentUser() user: User) {
    return this.rolesService.createRole(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '更新角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiBadRequestResponse({ description: '系统预置角色不可修改' })
  @ApiNotFoundResponse({ description: '角色不存在' })
  async updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() user: User,
  ) {
    await this.rolesService.updateRole(id, dto, user.id);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '删除角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiBadRequestResponse({
    description: '系统预置角色不可删除或该角色下仍有活跃用户',
  })
  @ApiNotFoundResponse({ description: '角色不存在' })
  async deleteRole(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.rolesService.deleteRole(id, user.id);
    return { success: true };
  }
}
