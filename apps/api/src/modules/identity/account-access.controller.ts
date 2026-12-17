import {
  Get,
  Post,
  Put,
  Param,
  ParseUUIDPipe,
  Body,
  Controller,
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

import {
  PlatformUserDto,
  ApartmentChoiceDto,
  ApartmentPinDto,
  SelectApartmentDto,
  ProvisionApartmentDto,
  ApartmentSessionDto,
  InvitationDto,
  AcceptInvitationDto,
} from './dto/access.dto';
import { PlatformService } from './platform.service';
import { ApartmentSessionService } from './apartment-session.service';
import { ApartmentTeamService } from './apartment-team.service';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { User } from './entities/user.entity';

@ApiTags('AccountAccess')
@ApiBearerAuth()
@SessionScope('account')
@Authenticated()
@Controller('staff/auth')
export class AccountAccessController {
  constructor(
    private readonly platform: PlatformService,
    private readonly sessions: ApartmentSessionService,
    private readonly team: ApartmentTeamService,
  ) {}

  @Get('access')
  @ApiOperation({ summary: '账号授权' })
  @ApiOkResponse({ type: PlatformUserDto })
  self(@CurrentUser() user: User) {
    return this.platform.self(user.id);
  }

  @Get('apartments')
  @ApiOperation({ summary: '本人可进入公寓' })
  @ApiOkResponse({ type: ApartmentChoiceDto, isArray: true })
  choices(@CurrentUser() user: User) {
    return this.sessions.choices(user.id);
  }

  @Put('apartments/:membershipId/pin')
  @ApiOperation({ summary: '设置本人公寓在运营面板的固定状态' })
  @ApiOkResponse({ type: ApartmentPinDto })
  setPin(
    @CurrentUser() user: User,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body() dto: ApartmentPinDto,
  ) {
    return this.sessions.setPin(user.id, membershipId, dto.pinned);
  }

  @Post('apartments')
  @ApiOperation({ summary: '创建公寓及首位所有者' })
  @ApiCreatedResponse({ type: SelectApartmentDto })
  provision(@CurrentUser() user: User, @Body() dto: ProvisionApartmentDto) {
    return this.platform.provision(user, dto);
  }

  @Post('apartment-session')
  @ApiOperation({ summary: '进入公寓' })
  @ApiCreatedResponse({ type: ApartmentSessionDto })
  enter(@CurrentUser() user: User, @Body() dto: SelectApartmentDto) {
    return this.sessions.issue(user, dto.apartmentId);
  }

  @Get('invitations')
  @ApiOperation({ summary: '查看本人邀请' })
  @ApiOkResponse({ type: InvitationDto, isArray: true })
  inbox(@CurrentUser() user: User) {
    return this.team.inbox(user.id);
  }

  @Post('invitations/accept')
  @ApiOperation({ summary: '接受邀请' })
  @ApiCreatedResponse({ type: SelectApartmentDto })
  accept(@CurrentUser() user: User, @Body() dto: AcceptInvitationDto) {
    return this.team.accept(user, dto);
  }
}
