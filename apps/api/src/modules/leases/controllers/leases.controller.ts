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
import { presentLease } from '../services/lease-presentation';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import {
  LeaseDetailResponseDto,
  LeaseListItemResponseDto,
} from '../dto/lease-response.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { RenewLeaseResultDto } from '../dto/renew-lease-result.dto';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { UpdateLeaseDto } from '../dto/update-lease.dto';
import { LeasesService } from '../services/leases.service';
import { RenewLeaseService } from '../services/renew-lease.service';
import { SignLeaseService } from '../services/sign-lease.service';

@ApiTags('Leases')
@Controller('staff/leases')
export class LeasesController {
  constructor(
    private readonly leasesService: LeasesService,
    private readonly signLeaseService: SignLeaseService,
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
  async getById(@Param('id', ParseUUIDPipe) id: string) {
    return presentLease(await this.leasesService.getById(id));
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_CORRECT)
  @ApiOkResponse({ type: LeaseDetailResponseDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateLeaseDto,
  ) {
    return presentLease(await this.leasesService.update(id, dto, user.id));
  }

  @Post(':id/void')
  @RequirePermissions(PERMISSIONS.CONTRACT_VOID)
  @ApiOperation({ summary: '作废草稿或待首款租约' })
  @ApiOkResponse({ description: '作废成功' })
  async void(@Param('id', ParseUUIDPipe) id: string) {
    await this.leasesService.void(id);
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
}
