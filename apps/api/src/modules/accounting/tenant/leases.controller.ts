import { businessToday } from '../../../common/utils/date.util';
import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import {
  RentChangePreviewDto,
  RentChangeRevisionDto,
} from '../../../shared/rent-change.dto';
import { OperatingRecordDeletionService } from '../../rental-properties';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import { LeaseAccountQueryService } from './lease-account-query.service';
import { VoidLeaseService } from '../void-lease.service';
import { checkoutRentPeriod } from '../../leases/entities/rental-month';
import { LeaseChangesService } from './lease-changes.service';
import {
  EditLeaseDto,
  ChangeLeaseTermDto,
  ChangeLeaseDepositDto,
  LeaseAmendmentDto,
  UpdateLeaseAmendmentDto,
  presentLease,
  CreateLeaseDto,
  ListLeasesQueryDto,
  RenewLeaseDto,
  RenewalPreviewDto,
  RenewLeaseService,
} from '../../leases';
import { LeaseContractSide } from '../../leases/entities/lease-contract.entity';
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
  InitialRentDto,
  LeaseDetailResponseDto,
  DepositChangeResultDto,
  LeaseListItemResponseDto,
} from './lease-response.dto';
import { RenewLeaseResultDto } from './renew-lease-result.dto';
import { SignLeaseService } from './sign-lease.service';

@ApiTags('Leases')
@SessionScope('business')
@Controller('staff/leases')
export class LeasesController {
  constructor(
    private readonly deletion: OperatingRecordDeletionService,
    private readonly leasesService: LeaseAccountQueryService,
    private readonly signLeaseService: SignLeaseService,
    private readonly voids: VoidLeaseService,
    private readonly changes: LeaseChangesService,
    private readonly renewLeaseService: RenewLeaseService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOkResponse({ type: PaginatedResponse(LeaseListItemResponseDto) })
  async list(@Query() query: ListLeasesQueryDto) {
    const result = await this.leasesService.list(query);
    return { ...result, items: result.items.map((item) => presentLease(item)) };
  }

  @Post('initial-rent')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '预览新签首期房租、附加费、押金和定金抵扣' })
  @ApiOkResponse({ type: InitialRentDto })
  initialRent(@Body() dto: CreateLeaseDto) {
    return this.signLeaseService.preview(dto);
  }
  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '录入已签租客合同并生成账单' })
  @ApiCreatedResponse({ type: LeaseDetailResponseDto })
  @ApiBadRequestResponse({ description: '房态、上游边界或计费规则校验失败' })
  async create(@Body() dto: CreateLeaseDto) {
    const lease = await this.signLeaseService.execute(dto);
    return presentLease({
      ...lease,
      canEdit: await this.changes.canEdit(lease),
      billingDates: this.changes.billingDates(lease),
    });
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
      ...(await this.changes.transferDetails(lease)),
      transferDefaults: lease.plannedTransferDate
        ? presentLease(
            lease,
            lease.plannedTransferDate < businessToday()
              ? businessToday()
              : lease.plannedTransferDate,
          )
        : undefined,
      canEdit: await this.changes.canEdit(lease),
      billingDates: this.changes.billingDates(lease),
      checkoutRentPeriod: lease.checkoutPlan
        ? checkoutRentPeriod(lease, lease.checkoutPlan.terminateDate)
        : undefined,
    });
  }

  @Post(':id/amendments/preview')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @HttpCode(200)
  @ApiOkResponse({ type: RentChangePreviewDto })
  @ApiOperation({ summary: '预览出租合同协商变更' })
  previewAmendment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LeaseAmendmentDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.amendRent(id, dto, user.id, true);
  }

  @Post(':id/amendments')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '登记出租合同协商变更' })
  async amendRent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LeaseAmendmentDto,
    @CurrentUser() user: User,
  ) {
    await this.changes.amendRent(id, dto, user.id);
  }

  @Patch(':id/amendments/:amendmentId')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '更正待生效协商变更' })
  correctAmendment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('amendmentId', ParseUUIDPipe) amendmentId: string,
    @Body() dto: UpdateLeaseAmendmentDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.correctAmendment(id, amendmentId, dto, user.id);
  }

  @Post(':id/amendments/:amendmentId/cancel')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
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

  @Patch(':id/before-move-in')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '编辑未履约租约并重新生成首期费用' })
  editBeforeMoveIn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditLeaseDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.edit(id, dto, user.id);
  }
  @Post(':id/term')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @HttpCode(204)
  @ApiOperation({ summary: '立即调整租期和自动续住约定' })
  changeTerm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeLeaseTermDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.changeTerm(id, dto, user.id);
  }
  @Post(':id/deposit')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.BILL_ADJUST)
  @HttpCode(200)
  @ApiOkResponse({ type: DepositChangeResultDto })
  @ApiOperation({ summary: '立即调整房租押金并生成补收或冲减明细' })
  changeDeposit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeLeaseDepositDto,
    @CurrentUser() user: User,
  ) {
    return this.changes.changeDeposit(id, dto, user.id);
  }
  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.CONTRACT_VOID)
  @ApiOperation({ summary: '作废草稿或待首款租约' })
  @ApiOkResponse({ description: '作废成功' })
  async void(@Param('id', ParseUUIDPipe) id: string) {
    await this.voids.void(id);
    return { success: true };
  }

  @Get(':id/renew/preview')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '核对续租月租、可续日期与待取消的退房预约' })
  @ApiOkResponse({ type: RenewalPreviewDto })
  previewRenewal(@Param('id', ParseUUIDPipe) id: string) {
    return this.renewLeaseService.preview(id);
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
