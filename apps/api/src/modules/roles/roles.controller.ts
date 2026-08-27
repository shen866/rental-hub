import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { CloneRoleTemplateDto } from './dto/clone-role-template.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { PERMISSIONS } from './permissions.constants';
import { RolesService } from './roles.service';

/** 角色管理接口（独立部署，全局角色） */
@ApiTags('Roles')
@ApiBearerAuth()
@Controller('staff/roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @ApiOperation({ summary: '角色列表（系统预置 + 自定义）' })
  listRoles() {
    return this.rolesService.listRoles();
  }

  @Post()
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '创建自定义角色' })
  createRole(@Body() dto: CreateRoleDto) {
    return this.rolesService.createRole(dto);
  }

  @Post('templates/:code/clone')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '从角色分工模板克隆创建自定义角色' })
  @ApiNotFoundResponse({ description: '角色模板不存在' })
  cloneTemplate(
    @Param('code') code: string,
    @Body() dto: CloneRoleTemplateDto,
  ) {
    return this.rolesService.cloneTemplate(code, dto);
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
