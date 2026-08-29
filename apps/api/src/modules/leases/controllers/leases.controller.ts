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
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../roles/permissions.constants';
import { User } from '../../users/entities/user.entity';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { LeaseDetailResponseDto } from '../dto/lease-response.dto';
import { SettleDepositResultDto } from '../dto/settle-deposit-result.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { RenewLeaseResultDto } from '../dto/renew-lease-result.dto';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { TerminateLeaseResultDto } from '../dto/terminate-lease-result.dto';
import { SettleDepositDto } from '../dto/settle-deposit.dto';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { UpdateLeaseDto } from '../dto/update-lease.dto';
import { Lease } from '../entities/lease.entity';
import { LeasesService } from '../services/leases.service';
import { ActivateLeaseService } from '../services/activate-lease.service';
import { RenewLeaseService } from '../services/renew-lease.service';
import { SettleDepositService } from '../services/settle-deposit.service';
import { SignLeaseService } from '../services/sign-lease.service';
import { TerminateLeaseService } from '../services/terminate-lease.service';

@ApiTags('Leases')
@Controller('staff/leases')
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
  @ApiOkResponse({ type: PaginatedResponse(Lease) })
  list(@Query() query: ListLeasesQueryDto) {
    return this.leasesService.list(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '创建租约（仅空置房间可以签约）' })
  @ApiCreatedResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '房间或租客不存在' })
  @ApiBadRequestResponse({ description: '仅空置房间可以签约' })
  create(@Body() dto: CreateLeaseDto) {
    return this.signLeaseService.execute(dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租约详情' })
  @ApiOkResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.leasesService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '变更租约' })
  @ApiOkResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '仅生效租约可以变更' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeaseDto) {
    return this.leasesService.update(id, dto);
  }

  @Post(':id/activate')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '激活租约（草稿 → 生效，占用房间）' })
  @ApiCreatedResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({
    description: '仅草稿状态的租约可以激活，或房间非空置',
  })
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.activateLeaseService.execute(id);
  }

  @Post(':id/renew')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '续租（lease.renew，RENEWED 接替 + 押金结转）' })
  @ApiCreatedResponse({ type: RenewLeaseResultDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '仅生效租约可以续租' })
  renew(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RenewLeaseDto,
  ) {
    return this.renewLeaseService.execute(id, dto, user.id);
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
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: TerminateLeaseDto,
  ) {
    return this.terminateLeaseService.execute(id, dto, user.id);
  }

  @Post(':id/deposit/settle')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '押金清算（deposit.settle：抵扣未结 → 退款/尾账）' })
  @ApiCreatedResponse({ type: SettleDepositResultDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '押金或账单状态不合法' })
  settleDeposit(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: SettleDepositDto,
  ) {
    return this.settleDepositService.execute(id, {
      operatorId: user.id,
      refundMethod: dto.refundMethod,
      note: dto.note,
    });
  }
}
