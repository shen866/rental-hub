import { SessionScope } from '../../common/decorators/session-scope.decorator';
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
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto';
import { PERMISSIONS } from './permissions.constants';
import { AddMemberDto } from './dto/add-member.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { UserOptionDto } from './dto/user-option.dto';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

/** 用户与成员管理接口（独立部署，系统全局用户） */
@ApiTags('Users')
@ApiBearerAuth()
@Controller('staff/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({
    summary: '用户列表（服务端分页，含角色，可按账号/姓名/手机号搜索）',
  })
  @ApiOkResponse({ type: PaginatedResponse(User) })
  listUsers(@Query() query: ListUsersQueryDto) {
    return this.usersService.listUsers(query);
  }

  @SessionScope('business')
  @Get('options')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiOperation({ summary: '工单负责人在职成员选项' })
  @ApiOkResponse({ type: [UserOptionDto] })
  listOptions() {
    return this.usersService.listActiveOptions();
  }

  @Post('members')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '添加成员（创建账号并设置角色）' })
  @ApiNotFoundResponse({ description: '角色不存在' })
  @ApiConflictResponse({ description: '该账号已注册' })
  addMember(@Body() dto: AddMemberDto, @CurrentUser() user: User) {
    return this.usersService.addMember(dto, user.id);
  }

  @Patch('members/:id')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '更新成员（姓名/角色/停用状态）' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '成员不存在' })
  async updateMember(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMemberDto,
  ) {
    await this.usersService.updateMember(user.id, id, dto);
    return { success: true };
  }

  @Delete('members/:id')
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @ApiOperation({ summary: '移除成员（删除账号）' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '成员不存在' })
  async removeMember(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.usersService.removeMember(user.id, id);
    return { success: true };
  }
  @Post('members/:id/ownership')
  @RequirePermissions(PERMISSIONS.OWNERSHIP_TRANSFER)
  @ApiOperation({ summary: '所有者验证当前密码并将所有权交给在职管理员' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async transferOwnership(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferOwnershipDto,
  ) {
    await this.usersService.transferOwnership(actor.id, id, dto.password);
    return { success: true };
  }
}
