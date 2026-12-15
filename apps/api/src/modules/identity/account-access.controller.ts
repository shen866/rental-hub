import { Get, Post, Body, Controller } from '@nestjs/common';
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
  CheckCredentialDto,
  CredentialAccountDto,
  RedeemCredentialDto,
  ApartmentChoiceDto,
  SelectApartmentDto,
  ProvisionApartmentDto,
  ApartmentSessionDto,
  InvitationDto,
  AcceptInvitationDto,
} from './dto/access.dto';
import { PlatformService } from './platform.service';
import { ApartmentSessionService } from './apartment-session.service';
import { ApartmentTeamService } from './apartment-team.service';
import { Public } from '../../common/decorators/public.decorator';
import { Throttle } from '@nestjs/throttler';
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

  @Post('credential-account')
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: '核对一次性凭证对应的登录账号，不消耗凭证' })
  @ApiCreatedResponse({ type: CredentialAccountDto })
  credentialAccount(@Body() dto: CheckCredentialDto) {
    return this.platform.credentialAccount(dto.token);
  }

  @Post('activate')
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: '激活账号或重置密码' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  activate(@Body() dto: RedeemCredentialDto) {
    return this.platform.redeem(dto);
  }

  @Get('apartments')
  @ApiOperation({ summary: '本人可进入公寓' })
  @ApiOkResponse({ type: ApartmentChoiceDto, isArray: true })
  choices(@CurrentUser() user: User) {
    return this.sessions.choices(user.id);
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
