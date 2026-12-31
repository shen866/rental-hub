import { Body, Controller, Get, Header, Post, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { User } from '../identity/entities/user.entity';
import { SmsGatewayService } from './sms-gateway.service';
import {
  SaveSmsSettingsDto,
  SelectSmsChannelDto,
  SmsSettingsDto,
  TestSmsDto,
  SmsCredentialDto,
  RevealSmsCredentialDto,
} from './dto/sms-settings.dto';

@ApiTags('Platform')
@ApiBearerAuth()
@SessionScope('platform')
@Authenticated()
@Controller('platform/sms')
export class SmsSettingsController {
  constructor(private readonly sms: SmsGatewayService) {}
  @Get()
  @ApiOperation({ summary: '查看短信验证码接口配置' })
  @ApiOkResponse({ type: SmsSettingsDto })
  settings(@CurrentUser() user: User) {
    return this.sms.settings(user.id);
  }
  @Post('credential')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: '系统管理员查看指定短信通道凭证' })
  @ApiCreatedResponse({ type: SmsCredentialDto })
  revealCredential(
    @CurrentUser() user: User,
    @Body() dto: RevealSmsCredentialDto,
  ) {
    return this.sms.revealCredential(user.id, dto.channelId, dto.revision);
  }
  @Put()
  @ApiOperation({ summary: '新建或编辑短信通道' })
  @ApiOkResponse({ type: SuccessResponseDto })
  save(@CurrentUser() user: User, @Body() dto: SaveSmsSettingsDto) {
    return this.sms.save(user.id, dto);
  }
  @Put('current')
  @ApiOperation({ summary: '选择当前短信通道及启用状态' })
  @ApiOkResponse({ type: SuccessResponseDto })
  select(@CurrentUser() user: User, @Body() dto: SelectSmsChannelDto) {
    return this.sms.select(user.id, dto);
  }
  @Post('test')
  @Throttle({ default: { limit: 1, ttl: 60000 } })
  @ApiOperation({ summary: '通过已保存接口发送无认证效力的测试短信' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  test(@CurrentUser() user: User, @Body() dto: TestSmsDto) {
    return this.sms.test(user.id, dto);
  }
}
