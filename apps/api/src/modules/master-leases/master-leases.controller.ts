import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBody,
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
import { PERMISSIONS } from '../identity/permissions.constants';
import { User } from '../identity/entities/user.entity';
import { ListMasterLeasesQueryDto } from './dto/list-master-leases-query.dto';
import { MasterLeaseExpiringResponseDto } from './dto/master-lease-expiring-response.dto';
import { ForceTerminateMasterLeaseResultDto } from './dto/force-terminate-master-lease-result.dto';
import { ForceTerminateMasterLeaseDto } from './dto/force-terminate-master-lease.dto';
import { MasterLeaseTerminationTaskDto } from './dto/master-lease-termination-task.dto';
import { LandlordDepositDetailDto } from './dto/landlord-deposit-detail.dto';
import { RenewMasterLeaseDto } from './dto/renew-master-lease.dto';
import { SignMasterLeaseDto } from './dto/sign-master-lease.dto';
import { TerminateMasterLeaseDto } from './dto/terminate-master-lease.dto';
import { TerminateMasterLeaseResultDto } from './dto/terminate-master-lease-result.dto';
import { MasterLease } from './entities/master-lease.entity';
import { ActivateMasterLeaseService } from './services/activate-master-lease.service';
import { LandlordDepositService } from './services/landlord-deposit.service';
import { MasterLeaseTerminationTaskService } from './services/master-lease-termination-task.service';
import { MasterLeasesService } from './services/master-leases.service';
import { RenewMasterLeaseService } from './services/renew-master-lease.service';
import { SignMasterLeaseService } from './services/sign-master-lease.service';
import { TerminateMasterLeaseService } from './services/terminate-master-lease.service';

/** 拿房合同接口（查看需 master_lease:view，操作需 master_lease:manage） */
@ApiTags('MasterLeases')
@Controller('staff/master-leases')
export class MasterLeasesController {
  constructor(
    private readonly masterLeasesService: MasterLeasesService,
    private readonly signMasterLeaseService: SignMasterLeaseService,
    private readonly activateMasterLeaseService: ActivateMasterLeaseService,
    private readonly renewMasterLeaseService: RenewMasterLeaseService,
    private readonly terminateMasterLeaseService: TerminateMasterLeaseService,
    private readonly terminationTaskService: MasterLeaseTerminationTaskService,
    private readonly landlordDepositService: LandlordDepositService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '拿房合同列表' })
  @ApiOkResponse({ type: PaginatedResponse(MasterLease) })
  list(@Query() query: ListMasterLeasesQueryDto) {
    return this.masterLeasesService.list(query, query.page, query.pageSize);
  }

  @Get('expiring')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({
    summary: '到期看板：未来 30 天内到期 + 已到期的拿房合同（不自动续租）',
  })
  @ApiOkResponse({ type: MasterLeaseExpiringResponseDto })
  expiring() {
    return this.masterLeasesService.findExpiring();
  }

  @Post()
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({ summary: '签约拿房合同（masterLease.sign）' })
  @ApiNotFoundResponse({ description: '公寓或房东不存在' })
  @ApiBadRequestResponse({ description: '该公寓已存在生效中的拿房合同' })
  sign(@Body() dto: SignMasterLeaseDto) {
    return this.signMasterLeaseService.execute(dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '拿房合同详情' })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.masterLeasesService.getById(id);
  }

  @Post(':id/activate')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({ summary: '激活拿房合同（masterLease.activate）' })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  @ApiBadRequestResponse({ description: '仅草稿状态的拿房合同可以激活' })
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.activateMasterLeaseService.execute(id);
  }

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.CONTRACT_VOID)
  @ApiOperation({ summary: '作废草稿拿房合同' })
  async void(@Param('id', ParseUUIDPipe) id: string) {
    await this.masterLeasesService.void(id);
    return { success: true };
  }

  @Post(':id/renew')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({
    summary: '续租（masterLease.renew，RENEWED 接替 + 押金结转）',
  })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  @ApiBadRequestResponse({ description: '仅生效中的拿房合同可以续租' })
  renew(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenewMasterLeaseDto,
  ) {
    return this.renewMasterLeaseService.execute(id, dto);
  }

  @Post(':id/terminate')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({ summary: '退房（masterLease.terminate，§5.4 全流程）' })
  @ApiCreatedResponse({ type: TerminateMasterLeaseResultDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  @ApiBadRequestResponse({ description: '仅生效中的拿房合同可以退房' })
  @ApiConflictResponse({
    description: '公寓内存在生效中的租约（返回待清租约列表）',
  })
  terminate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: TerminateMasterLeaseDto,
  ) {
    return this.terminateMasterLeaseService.execute(id, dto, user.id);
  }

  @Post(':id/force-terminate')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: '强制清退（后台任务受理；按 taskId 查询进度）',
  })
  @ApiBody({ type: ForceTerminateMasterLeaseDto })
  @ApiAcceptedResponse({ type: ForceTerminateMasterLeaseResultDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  @ApiBadRequestResponse({ description: '仅生效中的拿房合同可以强制清退' })
  async forceTerminate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: ForceTerminateMasterLeaseDto,
  ) {
    const task = await this.terminationTaskService.create(id, dto, user.id);
    return { taskId: task.id, status: task.status };
  }

  @Get('termination-tasks/:taskId')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '强制清退任务进度（逐租约步骤）' })
  @ApiOkResponse({ type: MasterLeaseTerminationTaskDto })
  @ApiNotFoundResponse({ description: '清退任务不存在' })
  getTerminationTask(@Param('taskId', ParseUUIDPipe) taskId: string) {
    return this.terminationTaskService.get(taskId);
  }

  @Post('termination-tasks/:taskId/retry')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: '重试失败的强制清退任务（沿用原请求参数）' })
  @ApiAcceptedResponse({ type: MasterLeaseTerminationTaskDto })
  @ApiNotFoundResponse({ description: '清退任务不存在' })
  @ApiBadRequestResponse({ description: '仅失败任务可以重试' })
  retryTerminationTask(@Param('taskId', ParseUUIDPipe) taskId: string) {
    return this.terminationTaskService.retry(taskId);
  }

  @Get(':id/termination-task')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '拿房合同最新清退任务（详情页恢复进度入口）' })
  @ApiOkResponse({ type: MasterLeaseTerminationTaskDto })
  getLatestTerminationTask(@Param('id', ParseUUIDPipe) id: string) {
    return this.terminationTaskService.getLatestByMasterLease(id);
  }

  @Get(':id/deposit')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '付房东押金详情（含流水）' })
  @ApiOkResponse({ type: LandlordDepositDetailDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在或没有押金记录' })
  async getDeposit(@Param('id', ParseUUIDPipe) id: string) {
    await this.masterLeasesService.getById(id);
    return this.landlordDepositService.getWithTransactions(id);
  }
}
