import { ApartmentManagementService } from '../../master-leases';
import { ExitPlanDto } from '../../master-leases';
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
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import {
  ListMasterLeasesQueryDto,
  MasterLeaseExpiringResponseDto,
  ForceTerminateMasterLeaseDto,
  SignMasterLeaseDto,
  TerminateMasterLeaseDto,
  MasterLeasesService,
  ManagementHandoverDto,
  MasterLeaseTerminationTaskDto,
} from '../../master-leases';
import { ForceTerminateMasterLeaseResultDto } from './force-terminate-master-lease-result.dto';
import {
  LandlordDepositDetailDto,
  LandlordDepositService,
} from '../../deposit-accounts';
import { TerminateMasterLeaseResultDto } from './terminate-master-lease-result.dto';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { MasterLeaseTerminationTaskService } from './master-lease-termination-task.service';
import { SignMasterLeaseService } from './sign-master-lease.service';
import { TerminateMasterLeaseService } from './terminate-master-lease.service';

import { ManagementHandoverService } from './management-handover.service';
import { ManagementHandover } from '../../master-leases/entities/management-handover.entity';

/** 拿房合同接口（查看需 master_lease:view，操作需 master_lease:manage） */
@ApiTags('MasterLeases')
@Controller('staff/master-leases')
export class MasterLeasesController {
  constructor(
    private readonly apartmentManagement: ApartmentManagementService,
    private readonly management: ManagementHandoverService,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly signMasterLeaseService: SignMasterLeaseService,
    private readonly terminateMasterLeaseService: TerminateMasterLeaseService,
    private readonly terminationTaskService: MasterLeaseTerminationTaskService,
    private readonly landlordDepositService: LandlordDepositService,
  ) {}

  @Post(':id/takeover')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '确认实际接管公寓' })
  takeOver(@Param('id', ParseUUIDPipe) id: string) {
    return this.apartmentManagement.takeOver(id);
  }

  @Post(':id/exit-plan')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_EXIT)
  @HttpCode(204)
  @ApiOperation({ summary: '登记或取消承包退出计划' })
  planExit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ExitPlanDto) {
    return this.apartmentManagement.planExit(
      id,
      dto.method === 'CANCEL' ? null : dto.method,
    );
  }

  @Get(':id/handover')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOkResponse({ type: ManagementHandover })
  getHandover(@Param('id', ParseUUIDPipe) id: string) {
    return this.management.get(id);
  }

  @Post(':id/handover')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_EXIT)
  @ApiCreatedResponse({ type: ManagementHandover })
  handover(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ManagementHandoverDto,
    @CurrentUser() user: User,
  ) {
    return this.management.execute(id, dto, user.id);
  }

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
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_EXIT)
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
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_EXIT)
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
