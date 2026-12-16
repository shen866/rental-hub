import {
  Get,
  Req,
  Patch,
  Post,
  Delete,
  Put,
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiExtension,
  ApiCreatedResponse,
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
} from '@nestjs/swagger';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import {
  ApartmentAuthorizationDto,
  ApartmentSettingsDto,
  TeamDto,
  CredentialDto,
  InviteAccountDto,
  MemberStatusDto,
  DelegateMembersDto,
  AssignedRolesDto,
} from './dto/access.dto';
import {
  ApartmentSessionService,
  type ApartmentActor,
} from './apartment-session.service';
import { ApartmentTeamService } from './apartment-team.service';

import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS, permissionRequirements } from './permissions.constants';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto';
import { CreateRoleDto } from './dto/create-role.dto';

@ApiTags('ApartmentAdmin')
@ApiBearerAuth()
@SessionScope('apartment')
@Controller('staff/apartment-admin')
export class ApartmentAdminController {
  constructor(
    private readonly sessions: ApartmentSessionService,
    private readonly team: ApartmentTeamService,
  ) {}

  @Get('authorization')
  @Authenticated()
  @ApiOperation({ summary: '重新核验当前公寓身份和有效权限' })
  @ApiOkResponse({ type: ApartmentAuthorizationDto })
  authorization(
    @Req() request: { apartmentAuthorization: ApartmentAuthorizationDto },
  ) {
    return request.apartmentAuthorization;
  }

  @Get('settings')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOperation({ summary: '读取本公寓经营设置' })
  @ApiOkResponse({ type: ApartmentSettingsDto })
  settings(@CurrentUser() user: ApartmentActor) {
    return this.sessions.settings(user);
  }

  @Patch('settings')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOperation({ summary: '更新本公寓经营设置' })
  @ApiOkResponse({ type: ApartmentSettingsDto })
  updateSettings(
    @CurrentUser() user: ApartmentActor,
    @Body() dto: ApartmentSettingsDto,
  ) {
    return this.sessions.updateSettings(user, dto);
  }

  @Get('team')
  @ApiExtension('x-permission-requirements', permissionRequirements)
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '本公寓成员与岗位' })
  @ApiOkResponse({ type: TeamDto })
  teamInfo(@CurrentUser() user: ApartmentActor) {
    return this.team.team(user);
  }

  @Post('invitations')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '按手机号邀请成员，七天内注册可接受' })
  @ApiCreatedResponse({ type: CredentialDto })
  invite(@CurrentUser() user: ApartmentActor, @Body() dto: InviteAccountDto) {
    return this.team.invite(user, dto);
  }

  @Delete('invitations/:id')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '撤销邀请' })
  @ApiOkResponse({ type: SuccessResponseDto })
  revoke(
    @CurrentUser() user: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.team.revoke(user, id);
  }

  @Put('members/:id/delegation')
  @RequirePermissions(PERMISSIONS.OWNERSHIP_TRANSFER)
  @ApiOperation({ summary: '所有者单独授权在职管理员管理普通成员' })
  @ApiOkResponse({ type: SuccessResponseDto })
  delegate(
    @CurrentUser() user: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DelegateMembersDto,
  ) {
    return this.team.delegate(user, id, dto.enabled);
  }

  @Patch('members/:id/status')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '停用或恢复成员' })
  @ApiOkResponse({ type: SuccessResponseDto })
  status(
    @CurrentUser() user: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MemberStatusDto,
  ) {
    return this.team.change(user, id, dto);
  }

  @Put('members/:id/roles')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '分配主辅岗位' })
  @ApiOkResponse({ type: SuccessResponseDto })
  assign(
    @CurrentUser() user: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignedRolesDto,
  ) {
    return this.team.change(user, id, dto);
  }

  @Delete('members/:id')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '结束成员关系' })
  @ApiOkResponse({ type: SuccessResponseDto })
  remove(
    @CurrentUser() user: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.team.change(user, id, 'remove');
  }

  @Post('members/:id/ownership')
  @RequirePermissions(PERMISSIONS.OWNERSHIP_TRANSFER)
  @ApiOperation({ summary: '交接公寓所有权' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  transfer(
    @CurrentUser() user: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferOwnershipDto,
  ) {
    return this.team.transfer(user, id, dto.password);
  }

  @Post('roles')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '创建本公寓角色' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  createRole(@CurrentUser() user: ApartmentActor, @Body() dto: CreateRoleDto) {
    return this.team.saveRole(user, dto);
  }

  @Delete('roles/:id')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '删除未使用的自定义岗位' })
  @ApiOkResponse({ type: SuccessResponseDto })
  retireRole(
    @CurrentUser() user: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.team.retireRole(user, id);
  }

  @Put('roles/:id')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @ApiOperation({ summary: '更新自定义角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  updateRole(
    @CurrentUser() user: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRoleDto,
  ) {
    return this.team.saveRole(user, dto, id);
  }
}
