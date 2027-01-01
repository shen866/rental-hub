import {
  Header,
  Post,
  Get,
  Put,
  Patch,
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
} from '@nestjs/swagger';
import { FailedEventDto } from '../events';
import { TransactionalSuccessAudit } from '../audit';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import {
  CreatePlatformUserDto,
  PlatformUserDto,
  PhoneAppealDto,
  SaveSystemRoleDto,
  AssignSystemRolesDto,
  HandoverDto,
  SaveQuotaDto,
  SystemOverviewDto,
  QuotaDto,
  SystemRolesDto,
  ReasonDto,
  ToggleDto,
  PlatformApartmentDto,
  AccessStatusDto,
  PlatformLogDto,
} from './dto/access.dto';
import { BillingFailureDto, OperationsDto } from './dto/operations.dto';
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

  @Get('failed-events')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '查看自动重试耗尽的异常事件' })
  @ApiOkResponse({ type: FailedEventDto, isArray: true })
  failedEvents(@CurrentUser() actor: User) {
    return this.platform.failedEvents(actor);
  }

  @Post('apartments/:apartmentId/events/:id/replay')
  @TransactionalSuccessAudit(true)
  @ApiOperation({ summary: '将异常事件重新加入投递队列' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  replayEvent(
    @CurrentUser() actor: User,
    @Param('apartmentId', ParseUUIDPipe) apartmentId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.platform.replayEvent(actor, apartmentId, id);
  }

  @Post('users')
  @ApiOperation({ summary: '创建无授权的系统账号' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  createUser(@CurrentUser() actor: User, @Body() input: CreatePlatformUserDto) {
    return this.platform.createUser(actor, input);
  }
  @Get('users')
  @ApiOperation({ summary: '查看用户、系统角色与额度' })
  @ApiOkResponse({ type: PlatformUserDto, isArray: true })
  users(@CurrentUser() user: User) {
    return this.platform.users(user);
  }

  @Get('appeals')
  @ApiOperation({ summary: '待人工核验的换号申请' })
  @ApiOkResponse({ type: PhoneAppealDto, isArray: true })
  appeals(@CurrentUser() user: User) {
    return this.platform.appeals(user);
  }
  @Put('appeals/:id')
  @ApiOperation({ summary: '系统管理员核验并处理换号申请' })
  @ApiOkResponse({ type: SuccessResponseDto })
  reviewAppeal(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleDto,
  ) {
    return this.platform.reviewAppeal(user, id, dto);
  }

  @Get('operations/billing-failures')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '系统管理员查看最近 100 条未解决的出账诊断' })
  @ApiOkResponse({ type: [BillingFailureDto] })
  billingFailures(@CurrentUser() user: User) {
    return this.platform.billingFailures(user);
  }

  @Get('operations')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '系统管理员只读查看运维任务结果' })
  @ApiOkResponse({ type: OperationsDto })
  operations(@CurrentUser() user: User) {
    return this.platform.operations(user);
  }

  @Get('overview')
  @ApiOperation({ summary: '系统资源使用情况' })
  @ApiOkResponse({ type: SystemOverviewDto })
  overview(@CurrentUser() user: User) {
    return this.platform.overview(user);
  }
  @Get('roles')
  @ApiOperation({ summary: '角色与权限目录' })
  @ApiOkResponse({ type: SystemRolesDto })
  roles(@CurrentUser() user: User) {
    return this.platform.roles(user);
  }
  @Put('roles')
  @ApiOperation({ summary: '保存系统角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  saveRole(@CurrentUser() user: User, @Body() dto: SaveSystemRoleDto) {
    return this.platform.saveRole(user, dto);
  }
  @Put('roles/:id/retire')
  @ApiOperation({ summary: '删除未分配角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  retireRole(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.platform.retireRole(user, id, dto.reason);
  }
  @Put('users/:id/roles')
  @ApiOperation({ summary: '分配系统角色' })
  @ApiOkResponse({ type: SuccessResponseDto })
  assign(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignSystemRolesDto,
  ) {
    return this.platform.assign(user, id, dto);
  }
  @Put('users/:id/handover')
  @ApiOperation({ summary: '交接系统管理员' })
  @ApiOkResponse({ type: SuccessResponseDto })
  handover(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HandoverDto,
  ) {
    return this.platform.handover(user, id, dto);
  }
  @Get('defaults')
  @ApiOperation({ summary: '系统默认额度' })
  @ApiOkResponse({ type: QuotaDto })
  defaults(@CurrentUser() user: User) {
    return this.platform.defaults(user);
  }
  @Put('quotas')
  @ApiOperation({ summary: '调整资源额度' })
  @ApiOkResponse({ type: SuccessResponseDto })
  quotas(@CurrentUser() user: User, @Body() dto: SaveQuotaDto) {
    return this.platform.quotas(user, dto);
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
