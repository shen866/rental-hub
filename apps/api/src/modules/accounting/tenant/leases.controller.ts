import { OperatingRecordDeletionService } from '../../rental-properties';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import { LeaseAccountQueryService } from './lease-account-query.service';
import { VoidLeaseService } from '../void-lease.service';
import { checkoutRentPeriod } from '../../leases/entities/rental-month';
import { LeaseCorrectionsService } from './lease-corrections.service';
import {
  ConfirmLeaseCorrectionDto,
  PreviewLeaseCorrectionDto,
  LeaseCorrectionVersionDto,
  LeaseCorrectionPreviewDto,
  LeaseCorrectionResultDto,
  presentLease,
  CreateLeaseDto,
  ListLeasesQueryDto,
  RenewLeaseDto,
  RenewLeaseService,
} from '../../leases';
import { LeaseContractSide } from '../../leases/entities/lease-contract.entity';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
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
import {
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import {
  LeaseDetailResponseDto,
  LeaseListItemResponseDto,
} from './lease-response.dto';
import { RenewLeaseResultDto } from './renew-lease-result.dto';
import { SignLeaseService } from './sign-lease.service';

@ApiTags('Leases')
@Controller('staff/leases')
export class LeasesController {
  constructor(
    private readonly deletion: OperatingRecordDeletionService,
    private readonly leasesService: LeaseAccountQueryService,
    private readonly signLeaseService: SignLeaseService,
    private readonly voids: VoidLeaseService,
    private readonly corrections: LeaseCorrectionsService,
    private readonly renewLeaseService: RenewLeaseService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOkResponse({ type: PaginatedResponse(LeaseListItemResponseDto) })
  async list(@Query() query: ListLeasesQueryDto) {
    const result = await this.leasesService.list(query);
    return { ...result, items: result.items.map(presentLease) };
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '录入已签租客合同并生成账单' })
  @ApiCreatedResponse({ type: LeaseDetailResponseDto })
  @ApiBadRequestResponse({ description: '房态、上游边界或计费规则校验失败' })
  async create(@Body() dto: CreateLeaseDto) {
    return presentLease(await this.signLeaseService.execute(dto));
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOkResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  async getById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    const lease = await this.leasesService.getById(id);
    if (
      !hasPermission(
        user.role?.permissions ?? [],
        PERMISSIONS.MASTER_LEASE_VIEW,
      )
    )
      lease.contracts = lease.contracts?.filter(
        (item) => item.side === LeaseContractSide.TENANT,
      );
    return presentLease({
      ...lease,
      checkoutRentPeriod: lease.checkoutPlan
        ? checkoutRentPeriod(lease, lease.checkoutPlan.terminateDate)
        : undefined,
    });
  }

  @Get(':id/corrections/versions')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOkResponse({ type: [LeaseCorrectionVersionDto] })
  correctionVersions(@Param('id', ParseUUIDPipe) id: string) {
    return this.corrections.versions(id);
  }

  @Post(':id/corrections/preview')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiCreatedResponse({ type: LeaseCorrectionPreviewDto })
  previewCorrection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PreviewLeaseCorrectionDto,
    @CurrentUser() user: User,
  ) {
    return this.corrections.preview(
      id,
      dto,
      hasPermission(user.role?.permissions ?? [], PERMISSIONS.BILL_ADJUST),
    );
  }

  @Post(':id/corrections')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiCreatedResponse({ type: LeaseCorrectionResultDto })
  confirmCorrection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmLeaseCorrectionDto,
    @CurrentUser() user: User,
  ) {
    return this.corrections.confirm(
      id,
      dto,
      user.id,
      hasPermission(user.role?.permissions ?? [], PERMISSIONS.BILL_ADJUST),
    );
  }

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.CONTRACT_VOID)
  @ApiOperation({ summary: '作废草稿或待首款租约' })
  @ApiOkResponse({ description: '作废成功' })
  async void(@Param('id', ParseUUIDPipe) id: string) {
    await this.voids.void(id);
    return { success: true };
  }

  @Post(':id/renew')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiCreatedResponse({ type: RenewLeaseResultDto })
  renew(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: RenewLeaseDto,
  ) {
    return this.renewLeaseService.execute(id, dto, user.id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '永久删除租约及其下游记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.remove('lease', id, user.id);
    return { success: true };
  }
}
