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
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { ListRolesQueryDto } from './dto/list-roles-query.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { Role } from './entities/role.entity';
import { PERMISSIONS } from './permissions.constants';
import { RolesService } from './roles.service';

/** 角色管理接口（独立部署，全局角色） */
@ApiTags('Roles')
@ApiBearerAuth()
@Controller('staff/roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @ApiOperation({
    summary: '角色列表（系统预置 + 自定义，服务端分页，可按名称/编码搜索）',
  })
  @ApiOkResponse({ type: PaginatedResponse(Role) })
  listRoles(@Query() query: ListRolesQueryDto) {
    return this.rolesService.listRoles(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '创建自定义角色' })
  createRole(@Body() dto: CreateRoleDto) {
    return this.rolesService.createRole(dto);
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
  ) {
    await this.rolesService.updateRole(id, dto);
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
  async deleteRole(@Param('id', ParseUUIDPipe) id: string) {
    await this.rolesService.deleteRole(id);
    return { success: true };
  }
}
