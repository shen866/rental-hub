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
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { User } from '../users/entities/user.entity';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { OrganizationMemberDto } from './dto/organization-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { OrganizationsService } from './organizations.service';
import { RolesService } from './roles.service';

/** 组织、成员与角色管理接口 */
@ApiTags('Organizations')
@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
    private readonly rolesService: RolesService,
  ) {}

  /** 我加入的组织列表 */
  @Get()
  @ApiOperation({ summary: '我加入的组织列表' })
  listMyOrganizations(@CurrentUser() user: User) {
    return this.organizationsService.listMyOrganizations(user.id);
  }

  @Post()
  @ApiOperation({ summary: '创建组织' })
  createOrganization(
    @CurrentUser() user: User,
    @Body() dto: CreateOrganizationDto,
  ) {
    return this.organizationsService.createOrganization(user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: '组织详情' })
  @ApiNotFoundResponse({ description: '组织不存在' })
  getOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.getOrganization(id, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: '更新组织' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '组织不存在' })
  async updateOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateOrganizationDto,
  ) {
    await this.organizationsService.updateOrganization(id, user.id, dto);
    return { success: true };
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除组织' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '组织不存在' })
  async deleteOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.organizationsService.deleteOrganization(id, user.id);
    return { success: true };
  }

  /** 组织成员列表 */
  @Get(':id/members')
  @ApiOperation({ summary: '组织成员列表' })
  @ApiOkResponse({ type: [OrganizationMemberDto] })
  listMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.listMembers(id, user.id);
  }

  @Post(':id/members')
  @ApiOperation({ summary: '添加组织成员' })
  @ApiNotFoundResponse({ description: '该手机号未注册或角色不存在' })
  @ApiConflictResponse({ description: '该用户已是组织成员' })
  addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: AddMemberDto,
  ) {
    return this.organizationsService.addMember(id, user.id, dto);
  }

  @Patch(':id/members/:memberId')
  @ApiOperation({ summary: '更新成员角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '成员不存在' })
  async updateMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateMemberDto,
  ) {
    await this.organizationsService.updateMember(id, memberId, user.id, dto);
    return { success: true };
  }

  @Delete(':id/members/:memberId')
  @ApiOperation({ summary: '移除组织成员' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiBadRequestResponse({ description: '不能移除自己' })
  @ApiNotFoundResponse({ description: '成员不存在' })
  async removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUser() user: User,
  ) {
    await this.organizationsService.removeMember(id, memberId, user.id);
    return { success: true };
  }

  /** 组织可用角色列表（系统预置 + 自定义） */
  @Get(':id/roles')
  @ApiOperation({ summary: '组织可用角色列表（系统预置 + 自定义）' })
  async listRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.organizationsService.assertActiveMember(id, user.id);
    return this.rolesService.listRoles(id);
  }

  @Post(':id/roles')
  @ApiOperation({ summary: '创建自定义角色' })
  async createRole(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: CreateRoleDto,
  ) {
    await this.organizationsService.assertOrgPermission(
      id,
      user.id,
      'org_role:manage',
    );
    return this.rolesService.createRole(id, dto);
  }

  @Patch(':id/roles/:roleId')
  @ApiOperation({ summary: '更新角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiBadRequestResponse({ description: '系统预置角色不可修改' })
  @ApiNotFoundResponse({ description: '角色不存在' })
  async updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateRoleDto,
  ) {
    await this.organizationsService.assertOrgPermission(
      id,
      user.id,
      'org_role:manage',
    );
    await this.rolesService.updateRole(roleId, id, dto);
    return { success: true };
  }

  @Delete(':id/roles/:roleId')
  @ApiOperation({ summary: '删除角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiBadRequestResponse({
    description: '系统预置角色不可删除或该角色下仍有活跃成员',
  })
  @ApiNotFoundResponse({ description: '角色不存在' })
  async deleteRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @CurrentUser() user: User,
  ) {
    await this.organizationsService.assertOrgPermission(
      id,
      user.id,
      'org_role:manage',
    );
    await this.rolesService.deleteRole(roleId, id);
    return { success: true };
  }
}
