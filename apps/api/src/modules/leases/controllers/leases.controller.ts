import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../../common/decorators/api-organization-id.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgId } from '../../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../organizations/permissions.constants';
import { User } from '../../users/entities/user.entity';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import {
  LeaseDetailResponseDto,
  LeaseListItemResponseDto,
} from '../dto/lease-response.dto';
import { SettleDepositResultDto } from '../dto/settle-deposit-result.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { RenewLeaseResultDto } from '../dto/renew-lease-result.dto';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { TerminateLeaseResultDto } from '../dto/terminate-lease-result.dto';
import { SettleDepositDto } from '../dto/settle-deposit.dto';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { UpdateLeaseDto } from '../dto/update-lease.dto';
import { LeasesService } from '../services/leases.service';
import { ActivateLeaseService } from '../services/activate-lease.service';
import { RenewLeaseService } from '../services/renew-lease.service';
import { SettleDepositService } from '../services/settle-deposit.service';
import { SignLeaseService } from '../services/sign-lease.service';
import { TerminateLeaseService } from '../services/terminate-lease.service';

/** 租约管理接口 */
@ApiTags('Leases')
@ApiOrganizationId()
@Controller('leases')
export class LeasesController {
  constructor(
    private readonly leasesService: LeasesService,
    private readonly signLeaseService: SignLeaseService,
    private readonly activateLeaseService: ActivateLeaseService,
    private readonly terminateLeaseService: TerminateLeaseService,
    private readonly renewLeaseService: RenewLeaseService,
    private readonly settleDepositService: SettleDepositService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租约列表（可按状态/关键字筛选）' })
  @ApiOkResponse({ type: [LeaseListItemResponseDto] })
  list(@OrgId() orgId: string, @Query() query: ListLeasesQueryDto) {
    return this.leasesService.list(orgId, query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '创建租约（仅空置房间可以签约）' })
  @ApiCreatedResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '房间或租客不存在' })
  @ApiBadRequestResponse({ description: '仅空置房间可以签约' })
  create(@OrgId() orgId: string, @Body() dto: CreateLeaseDto) {
    return this.signLeaseService.execute(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租约详情' })
  @ApiOkResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.leasesService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '变更租约' })
  @ApiOkResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '仅生效租约可以变更' })
  update(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeaseDto,
  ) {
    return this.leasesService.update(orgId, id, dto);
  }

  @Post(':id/activate')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '激活租约（草稿 → 生效，占用房间）' })
  @ApiCreatedResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({
    description: '仅草稿状态的租约可以激活，或房间非空置',
  })
  activate(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.activateLeaseService.execute(orgId, id);
  }

  @Post(':id/renew')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '续租（lease.renew，RENEWED 接替 + 押金结转）' })
  @ApiCreatedResponse({ type: RenewLeaseResultDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '仅生效租约可以续租' })
  renew(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RenewLeaseDto,
  ) {
    return this.renewLeaseService.execute(orgId, id, dto, user.id);
  }

  @Post(':id/terminate')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    summary: '退租（lease.terminate 完整编排：验收 → 终表 → 清算 → 释放）',
  })
  @ApiCreatedResponse({ type: TerminateLeaseResultDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '仅生效租约可以退租' })
  terminate(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: TerminateLeaseDto,
  ) {
    return this.terminateLeaseService.execute(orgId, id, dto, user.id);
  }

  @Post(':id/deposit/settle')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '押金清算（deposit.settle：抵扣未结 → 退款/尾账）' })
  @ApiCreatedResponse({ type: SettleDepositResultDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '押金或账单状态不合法' })
  settleDeposit(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: SettleDepositDto,
  ) {
    return this.settleDepositService.execute(orgId, id, {
      operatorId: user.id,
      refundMethod: dto.refundMethod,
      note: dto.note,
    });
  }
}
