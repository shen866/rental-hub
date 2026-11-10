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
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { LeaseDetailResponseDto } from '../dto/lease-response.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { RenewLeaseResultDto } from '../dto/renew-lease-result.dto';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { UpdateLeaseDto } from '../dto/update-lease.dto';
import { Lease } from '../entities/lease.entity';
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
  @ApiOkResponse({ type: PaginatedResponse(Lease) })
  list(@Query() query: ListLeasesQueryDto) {
    return this.leasesService.list(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '创建待首款租约并生成首期账单' })
  @ApiCreatedResponse({ type: LeaseDetailResponseDto })
  @ApiBadRequestResponse({ description: '房态、上游边界或计费规则校验失败' })
  create(@Body() dto: CreateLeaseDto) {
    return this.signLeaseService.execute(dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOkResponse({ type: LeaseDetailResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.leasesService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOkResponse({ type: LeaseDetailResponseDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateLeaseDto,
  ) {
    return this.leasesService.update(id, dto, user.id);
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
