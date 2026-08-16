import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../common/decorators/api-organization-id.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { User } from '../users/entities/user.entity';
import { ListMasterLeasesQueryDto } from './dto/list-master-leases-query.dto';
import { ForceTerminateMasterLeaseResultDto } from './dto/force-terminate-master-lease-result.dto';
import { ForceTerminateMasterLeaseDto } from './dto/force-terminate-master-lease.dto';
import { LandlordDepositDetailDto } from './dto/landlord-deposit-detail.dto';
import { PayLandlordDepositDto } from './dto/pay-landlord-deposit.dto';
import { RenewMasterLeaseDto } from './dto/renew-master-lease.dto';
import { SettleLandlordDepositResultDto } from './dto/settle-landlord-deposit-result.dto';
import { SettleLandlordDepositDto } from './dto/settle-landlord-deposit.dto';
import { SignMasterLeaseDto } from './dto/sign-master-lease.dto';
import { TerminateMasterLeaseDto } from './dto/terminate-master-lease.dto';
import { TerminateMasterLeaseResultDto } from './dto/terminate-master-lease-result.dto';
import { ActivateMasterLeaseService } from './services/activate-master-lease.service';
import { ForceTerminateMasterLeaseService } from './services/force-terminate-master-lease.service';
import { LandlordDepositService } from './services/landlord-deposit.service';
import { MasterLeasesService } from './services/master-leases.service';
import { RenewMasterLeaseService } from './services/renew-master-lease.service';
import { SettleLandlordDepositService } from './services/settle-landlord-deposit.service';
import { SignMasterLeaseService } from './services/sign-master-lease.service';
import { TerminateMasterLeaseService } from './services/terminate-master-lease.service';

/** 拿房合同接口（查看需 master_lease:view，操作需 master_lease:manage） */
@ApiTags('MasterLeases')
@ApiOrganizationId()
@Controller('master-leases')
export class MasterLeasesController {
  constructor(
    private readonly masterLeasesService: MasterLeasesService,
    private readonly signMasterLeaseService: SignMasterLeaseService,
    private readonly activateMasterLeaseService: ActivateMasterLeaseService,
    private readonly renewMasterLeaseService: RenewMasterLeaseService,
    private readonly terminateMasterLeaseService: TerminateMasterLeaseService,
    private readonly forceTerminateMasterLeaseService: ForceTerminateMasterLeaseService,
    private readonly settleLandlordDepositService: SettleLandlordDepositService,
    private readonly landlordDepositService: LandlordDepositService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '拿房合同列表' })
  list(@OrgId() orgId: string, @Query() query: ListMasterLeasesQueryDto) {
    return this.masterLeasesService.list(orgId, query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({ summary: '签约拿房合同（masterLease.sign）' })
  @ApiNotFoundResponse({ description: '公寓或房东不存在' })
  @ApiBadRequestResponse({ description: '该公寓已存在生效中的拿房合同' })
  sign(@OrgId() orgId: string, @Body() dto: SignMasterLeaseDto) {
    return this.signMasterLeaseService.execute(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '拿房合同详情' })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.masterLeasesService.getById(orgId, id);
  }

  @Post(':id/activate')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({ summary: '激活拿房合同（masterLease.activate）' })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  @ApiBadRequestResponse({ description: '仅草稿状态的拿房合同可以激活' })
  activate(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.activateMasterLeaseService.execute(orgId, id);
  }

  @Post(':id/renew')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({
    summary: '续租（masterLease.renew，RENEWED 接替 + 押金结转）',
  })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  @ApiBadRequestResponse({ description: '仅生效中的拿房合同可以续租' })
  renew(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenewMasterLeaseDto,
  ) {
    return this.renewMasterLeaseService.execute(orgId, id, dto);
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
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: TerminateMasterLeaseDto,
  ) {
    return this.terminateMasterLeaseService.execute(orgId, id, dto, user.id);
  }

  @Post(':id/force-terminate')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({ summary: '强制清退（masterLease.forceTerminate）' })
  @ApiBody({ type: ForceTerminateMasterLeaseDto })
  @ApiCreatedResponse({ type: ForceTerminateMasterLeaseResultDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在' })
  @ApiBadRequestResponse({ description: '仅生效中的拿房合同可以强制清退' })
  forceTerminate(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: TerminateMasterLeaseDto,
  ) {
    return this.forceTerminateMasterLeaseService.execute(
      orgId,
      id,
      dto,
      user.id,
    );
  }

  @Get(':id/deposit')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_VIEW)
  @ApiOperation({ summary: '付房东押金详情（含流水）' })
  @ApiOkResponse({ type: LandlordDepositDetailDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在或没有押金记录' })
  async getDeposit(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.masterLeasesService.getById(orgId, id);
    return this.landlordDepositService.getWithTransactions(id);
  }

  @Post(':id/deposit/pay')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({ summary: '支付付房东押金（只落 PAY 流水，不经应付）' })
  @ApiNotFoundResponse({ description: '拿房合同不存在或没有押金记录' })
  @ApiBadRequestResponse({ description: '支付金额不合法' })
  async payDeposit(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: PayLandlordDepositDto,
  ) {
    await this.masterLeasesService.getById(orgId, id);
    return this.landlordDepositService.pay(id, {
      amount: dto.amount,
      method: dto.method,
      paidAt: dto.paidAt ? new Date(dto.paidAt) : undefined,
      operatorId: user.id,
      note: dto.note,
    });
  }

  @Post(':id/deposit/settle')
  @RequirePermissions(PERMISSIONS.MASTER_LEASE_MANAGE)
  @ApiOperation({
    summary: '房东押金清算（landlordDeposit.settle：被扣 + 回收）',
  })
  @ApiCreatedResponse({ type: SettleLandlordDepositResultDto })
  @ApiNotFoundResponse({ description: '拿房合同不存在或没有押金记录' })
  @ApiBadRequestResponse({ description: '扣减加回收金额超过押金可用额' })
  settleDeposit(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: SettleLandlordDepositDto,
  ) {
    return this.settleLandlordDepositService.execute(orgId, id, {
      ...dto,
      operatorId: user.id,
    });
  }
}
