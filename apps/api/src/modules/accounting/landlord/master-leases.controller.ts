import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import {
  RentChangePreviewDto,
  RentChangeRevisionDto,
} from '../../../shared/rent-change.dto';
import { MasterLeaseChangesService } from './master-lease-changes.service';
import {
  MasterLeaseCorrectionDto,
  MasterLeaseCorrectionPreviewDto,
} from './master-lease-correction.dto';
import { OperatingRecordDeletionService } from '../../rental-properties';
import { User } from '../../identity/entities/user.entity';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ApartmentExitDto, ExitImpactDto } from './apartment-exit.dto';
import { ApartmentManagementService } from '../../master-leases';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import {
  ListMasterLeasesQueryDto,
  MasterLeaseExpiringResponseDto,
  MasterLeaseAmendmentDto,
  UpdateMasterLeaseAmendmentDto,
  SignMasterLeaseDto,
  MasterLeasesService,
} from '../../master-leases';
import {
  LandlordDepositDetailDto,
  LandlordDepositService,
} from '../../deposit-accounts';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { SignMasterLeaseService } from './sign-master-lease.service';

import { ManagementHandoverService } from './management-handover.service';
import { ManagementHandover } from '../../master-leases/entities/management-handover.entity';

/** 拿房合同接口（查看需 master_lease:view，操作需 master_lease:manage） */
@ApiTags('MasterLeases')
@SessionScope('business')
@Controller('staff/master-leases')
export class MasterLeasesController {
  constructor(
    private readonly changes: MasterLeaseChangesService,
    private readonly deletion: OperatingRecordDeletionService,
    private readonly apartmentManagement: ApartmentManagementService,
    private readonly management: ManagementHandoverService,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly signMasterLeaseService: SignMasterLeaseService,
    private readonly landlordDepositService: LandlordDepositService,
  ) {}

  @Post(':id/takeover')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '确认实际接管公寓' })
  takeOver(@Param('id', ParseUUIDPipe) id: string) {
    return this.apartmentManagement.takeOver(id);
  }

  @Get(':id/handover')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOkResponse({ type: ManagementHandover })
  getHandover(@Param('id', ParseUUIDPipe) id: string) {
    return this.management.get(id);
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

  @Post(':id/amendments/preview')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @HttpCode(200)
  @ApiOkResponse({ type: RentChangePreviewDto })
  @ApiOperation({ summary: '预览拿房合同协商变更' })
  previewAmendment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MasterLeaseAmendmentDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.amend(id, dto, user.id, true);
  }

  @Post(':id/amendments')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '登记拿房合同协商变更' })
  async amend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MasterLeaseAmendmentDto,
    @CurrentUser() user: User,
  ) {
    await this.changes.amend(id, dto, user.id);
  }

  @Patch(':id/amendments/:amendmentId')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '更正待生效协商变更' })
  correctAmendment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('amendmentId', ParseUUIDPipe) amendmentId: string,
    @Body() dto: UpdateMasterLeaseAmendmentDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.correctAmendment(id, amendmentId, dto, user.id);
  }

  @Post(':id/amendments/:amendmentId/cancel')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '撤销待生效协商变更' })
  cancelAmendment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('amendmentId', ParseUUIDPipe) amendmentId: string,
    @Body() dto: RentChangeRevisionDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.cancelAmendment(id, amendmentId, dto, user.id);
  }

  @Post(':id/corrections/preview')
  @RequirePermissions(
    PERMISSIONS.MASTER_LEASE_MANAGE,
    PERMISSIONS.EXPENSE_MANAGE,
  )
  @HttpCode(200)
  @ApiOkResponse({ type: MasterLeaseCorrectionPreviewDto })
  @ApiOperation({ summary: '预览拿房合同更正后的账期及差额' })
  previewCorrection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MasterLeaseCorrectionDto,
  ) {
    return this.changes.previewCorrection(id, dto);
  }

  @Post(':id/corrections')
  @RequirePermissions(
    PERMISSIONS.MASTER_LEASE_MANAGE,
    PERMISSIONS.EXPENSE_MANAGE,
  )
  @HttpCode(204)
  @ApiOperation({ summary: '更正拿房合同录入条款' })
  correct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MasterLeaseCorrectionDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.correct(id, dto, user.id);
  }

  @Get(':id/exit/preview')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_EXIT)
  @ApiOkResponse({ type: ExitImpactDto })
  previewExit(@Param('id', ParseUUIDPipe) id: string) {
    return this.apartmentManagement.previewExit(id);
  }

  @Post(':id/exit')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_EXIT)
  @ApiOperation({ summary: '公寓退出并登记结算收支' })
  @HttpCode(204)
  exit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApartmentExitDto) {
    return this.apartmentManagement.exit(
      id,
      new Date(dto.exitedAt),
      dto.income,
      dto.expense,
      dto.previewToken,
    );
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

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '永久删除拿房合同及其下游记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.remove('masterLease', id, user.id);
    return { success: true };
  }
}
