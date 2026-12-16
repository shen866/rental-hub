import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from './permissions.constants';
import { UserOptionDto } from './dto/user-option.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('staff/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @SessionScope('business')
  @Get('options')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiOperation({ summary: '工单负责人在职成员选项' })
  @ApiOkResponse({ type: [UserOptionDto] })
  listOptions() {
    return this.usersService.listActiveOptions();
  }
}
