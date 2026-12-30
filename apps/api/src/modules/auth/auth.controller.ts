import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { User } from '../identity/entities/user.entity';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { AuthService } from './auth.service';
import { AuthUserDto } from '../identity';
import { AuthResponseDto } from './dto/auth-response.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { SmsAuthService } from './sms-auth.service';
import {
  RegistrationPhoneDto,
  AccessCodeDto,
  BindPhoneDto,
  PhoneCodeDto,
  RecoveryDto,
  SmsRegistrationDto,
  SmsPasswordDto,
} from './dto/sms.dto';

@ApiTags('Auth')
@SessionScope('profile')
@Authenticated()
@Controller('staff/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sms: SmsAuthService,
  ) {}

  @Post('access/code')
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: '获取登录或找回密码验证码' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async sendAccessCode(@Body() dto: AccessCodeDto) {
    await this.sms.sendAccessCode(dto);
    return { success: true };
  }
  @Post('login/sms')
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: '验证码登录' })
  @ApiCreatedResponse({ type: AuthResponseDto })
  async smsLogin(@Body() dto: PhoneCodeDto) {
    return this.authService.buildAuthResult(await this.sms.verifyAccess(dto));
  }
  @Post('recover')
  @Public()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: '通过注册号码找回密码' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async recover(@Body() dto: RecoveryDto) {
    await this.sms.verifyAccess(dto);
    return { success: true };
  }
  @Post('phone/old')
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: '验证当前号码' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async oldCode(@CurrentUser() user: User) {
    await this.sms.sendOldCode(user);
    return { success: true };
  }
  @Post('phone/new')
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: '验证新号码' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async newCode(@CurrentUser() user: User, @Body() dto: RegistrationPhoneDto) {
    await this.sms.sendNewCode(user, dto.phone);
    return { success: true };
  }
  @Post('phone/appeal')
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60000, limit: 3 } })
  @ApiOperation({ summary: '验证新号码并提交换号申诉' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async appeal(@CurrentUser() user: User, @Body() dto: BindPhoneDto) {
    await this.sms.appeal(user, dto);
    return { success: true };
  }

  @Post('phone/bind')
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: '绑定或更换手机号' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async bind(@CurrentUser() user: User, @Body() dto: BindPhoneDto) {
    await this.sms.bind(user, dto);
    return { success: true };
  }
  @Post('register/code')
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  @ApiOperation({ summary: '向注册手机号发送验证码' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async sendRegistrationCode(@Body() dto: RegistrationPhoneDto) {
    await this.sms.sendRegistrationCode(dto.phone);
    return { success: true };
  }

  @Post('register')
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: '验证手机号并注册账号' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async register(@Body() dto: SmsRegistrationDto) {
    await this.sms.register(dto);
    return { success: true };
  }

  @Post('password/code')
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  @ApiOperation({ summary: '向当前账号的注册手机号发送验证码' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async sendPasswordCode(@CurrentUser() user: User) {
    await this.sms.sendPasswordCode(user);
    return { success: true };
  }

  @Patch('password/sms')
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: '验证注册手机号后修改密码' })
  @ApiOkResponse({ type: SuccessResponseDto })
  async changePasswordBySms(
    @CurrentUser() user: User,
    @Body() dto: SmsPasswordDto,
  ) {
    await this.sms.changePassword(user, dto);
    return { success: true };
  }

  @Public()
  @Post('login')
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: '登录并获取 JWT' })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({ description: '账号或密码错误' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Get('profile')
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前用户信息' })
  @ApiOkResponse({ type: AuthUserDto })
  @ApiUnauthorizedResponse({ description: '未登录或登录已失效' })
  getProfile(@CurrentUser() user: User) {
    return this.authService.getProfile(user.id);
  }

  @Patch('profile')
  @ApiBearerAuth()
  @ApiOperation({ summary: '修改自己的姓名和联系电话' })
  @ApiOkResponse({ type: SuccessResponseDto })
  async updateProfile(
    @CurrentUser() user: User,
    @Body() dto: UpdateProfileDto,
  ) {
    await this.authService.updateProfile(user.id, dto.username, dto.phone);
    return { success: true };
  }

  @Patch('password')
  @ApiBearerAuth()
  @ApiOperation({ summary: '修改密码' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiUnauthorizedResponse({ description: '原密码错误' })
  async changePassword(
    @CurrentUser() user: User,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.authService.changePassword(user.id, dto);
    return { success: true };
  }
}
