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
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../organizations/permissions.constants';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { UpdateLeaseDto } from '../dto/update-lease.dto';
import { LeasesService } from '../services/leases.service';
import { ActivateLeaseService } from '../services/activate-lease.service';
import { SignLeaseService } from '../services/sign-lease.service';

/** 租约管理接口 */
@ApiTags('Leases')
@ApiOrganizationId()
@Controller('leases')
export class LeasesController {
  constructor(
    private readonly leasesService: LeasesService,
    private readonly signLeaseService: SignLeaseService,
    private readonly activateLeaseService: ActivateLeaseService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租约列表（可按状态/关键字筛选）' })
  list(@OrgId() orgId: string, @Query() query: ListLeasesQueryDto) {
    return this.leasesService.list(orgId, query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '创建租约（仅空置房间可以签约）' })
  @ApiNotFoundResponse({ description: '房间或租客不存在' })
  @ApiBadRequestResponse({ description: '仅空置房间可以签约' })
  create(@OrgId() orgId: string, @Body() dto: CreateLeaseDto) {
    return this.signLeaseService.execute(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租约详情' })
  @ApiNotFoundResponse({ description: '租约不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.leasesService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '变更租约' })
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
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({
    description: '仅草稿状态的租约可以激活，或房间非空置',
  })
  activate(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.activateLeaseService.execute(orgId, id);
  }

  @Post(':id/terminate')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '退租（结算账单并释放房间）' })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({ description: '仅生效租约可以退租' })
  terminate(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.leasesService.terminate(orgId, id);
  }
}
