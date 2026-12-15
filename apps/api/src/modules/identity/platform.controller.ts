import {
  Get,
  Post,
  Put,
  Patch,
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiCreatedResponse,
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
} from '@nestjs/swagger';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import {
  PlatformUserDto,
  CredentialDto,
  NewAccountDto,
  ReasonDto,
  GrantDto,
  ToggleDto,
  PlatformApartmentDto,
  AccessStatusDto,
  PlatformLogDto,
} from './dto/access.dto';
import { PlatformService } from './platform.service';

import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { User } from './entities/user.entity';

@ApiTags('Platform')
@ApiBearerAuth()
@SessionScope('platform')
@Authenticated()
@Controller('platform')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get('users')
  @ApiOperation({ summary: '查账号与授权' })
  @ApiOkResponse({ type: PlatformUserDto, isArray: true })
  users(@CurrentUser() user: User) {
    return this.platform.users(user);
  }

  @Post('users')
  @ApiOperation({ summary: '开户并签发激活凭证' })
  @ApiCreatedResponse({ type: CredentialDto })
  open(@CurrentUser() user: User, @Body() dto: NewAccountDto) {
    return this.platform.open(user, dto);
  }

  @Post('users/:id/credentials')
  @ApiOperation({ summary: '重新签发一次性凭证' })
  @ApiCreatedResponse({ type: CredentialDto })
  reissue(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.platform.reissue(user, id, dto.reason);
  }

  @Put('users/:id/grants')
  @ApiOperation({ summary: '修改平台权限或建寓资格' })
  @ApiOkResponse({ type: SuccessResponseDto })
  grant(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GrantDto,
  ) {
    return this.platform.changeAccount(user, id, dto, dto.permission);
  }

  @Patch('users/:id/status')
  @ApiOperation({ summary: '停用或恢复账号' })
  @ApiOkResponse({ type: SuccessResponseDto })
  status(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleDto,
  ) {
    return this.platform.changeAccount(user, id, dto);
  }

  @Get('apartments')
  @ApiOperation({ summary: '查看公寓服务状态' })
  @ApiOkResponse({ type: PlatformApartmentDto, isArray: true })
  apartments(@CurrentUser() user: User) {
    return this.platform.apartments(user);
  }

  @Patch('apartments/:id/access')
  @ApiOperation({ summary: '停用或恢复公寓' })
  @ApiOkResponse({ type: SuccessResponseDto })
  access(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AccessStatusDto,
  ) {
    return this.platform.access(user, id, dto);
  }

  @Put('apartments/:id/breaks/:version/confirm')
  @ApiOperation({ summary: '确认补跑公寓停用期间缺失的出账任务' })
  @ApiOkResponse({ type: SuccessResponseDto })
  confirmBreak(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
    @Body() dto: ReasonDto,
  ) {
    return this.platform.confirmBreak(actor, id, version, dto.reason);
  }

  @Get('audits')
  @ApiOperation({ summary: '最近一百条平台操作' })
  @ApiOkResponse({ type: PlatformLogDto, isArray: true })
  logs(@CurrentUser() user: User) {
    return this.platform.logs(user);
  }
}
