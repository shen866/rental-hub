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
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireSystemPermission } from '../../common/decorators/require-system-permission.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { SYSTEM_PERMISSIONS } from '../../common/system-permissions';
import { User } from '../users/entities/user.entity';
import { AdminUsersService } from './admin-users.service';
import { SetSystemRoleDto } from './dto/set-system-role.dto';

/** 平台用户管理接口 */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly adminUsersService: AdminUsersService) {}

  @Get()
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_USER_MANAGE)
  @ApiOperation({ summary: '全部用户列表' })
  listUsers() {
    return this.adminUsersService.listUsers();
  }

  @Patch(':id/system-role')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_USER_MANAGE)
  @ApiOperation({ summary: '设置用户系统角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '用户不存在' })
  @ApiBadRequestResponse({ description: '不能取消自己的系统管理员角色' })
  async setSystemRole(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: User,
    @Body() dto: SetSystemRoleDto,
  ) {
    await this.adminUsersService.setSystemRole(actor, id, dto.systemRole);
    return { success: true };
  }
}
