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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { OrganizationsService } from './organizations.service';
import { RolesService } from './roles.service';

/** 组织、成员与角色管理接口 */
@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
    private readonly rolesService: RolesService,
  ) {}

  /** 我加入的组织列表 */
  @Get()
  listMyOrganizations(@CurrentUser() user: User) {
    return this.organizationsService.listMyOrganizations(user.id);
  }

  @Post()
  createOrganization(
    @CurrentUser() user: User,
    @Body() dto: CreateOrganizationDto,
  ) {
    return this.organizationsService.createOrganization(user.id, dto);
  }

  @Get(':id')
  getOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.getOrganization(id, user.id);
  }

  @Patch(':id')
  async updateOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateOrganizationDto,
  ) {
    await this.organizationsService.updateOrganization(id, user.id, dto);
    return { success: true };
  }

  @Delete(':id')
  async deleteOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.organizationsService.deleteOrganization(id, user.id);
    return { success: true };
  }

  /** 组织成员列表 */
  @Get(':id/members')
  listMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.listMembers(id, user.id);
  }

  @Post(':id/members')
  addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: AddMemberDto,
  ) {
    return this.organizationsService.addMember(id, user.id, dto);
  }

  @Patch(':id/members/:memberId')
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
  async listRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.organizationsService.assertActiveMember(id, user.id);
    return this.rolesService.listRoles(id);
  }

  @Post(':id/roles')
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
