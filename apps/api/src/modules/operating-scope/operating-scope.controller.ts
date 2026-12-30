import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { User } from '../identity/entities/user.entity';
import {
  OperatingScopeDto,
  ResolveOperatingScopeDto,
} from './operating-scope.dto';
import { OperatingScopeService } from './operating-scope.service';

@ApiTags('OperatingScope')
@ApiBearerAuth()
@SessionScope('account')
@Authenticated()
@Controller('staff/auth/operating-scope')
export class OperatingScopeController {
  constructor(private readonly scopes: OperatingScopeService) {}

  @Post('resolve')
  @HttpCode(200)
  @ApiOperation({ summary: '按业务权限查询当前公寓组合中可用的公寓' })
  @ApiOkResponse({ type: OperatingScopeDto })
  resolve(@CurrentUser() user: User, @Body() dto: ResolveOperatingScopeDto) {
    return this.scopes.preview(user, dto);
  }
}
