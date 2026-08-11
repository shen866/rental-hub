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
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { CreateLeaseDto } from './dto/create-lease.dto';
import { ListLeasesQueryDto } from './dto/list-leases-query.dto';
import { UpdateLeaseDto } from './dto/update-lease.dto';
import { LeasesService } from './leases.service';

/** 租约管理接口 */
@Controller('leases')
export class LeasesController {
  constructor(private readonly leasesService: LeasesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  list(@OrgId() orgId: string, @Query() query: ListLeasesQueryDto) {
    return this.leasesService.list(orgId, query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  create(@OrgId() orgId: string, @Body() dto: CreateLeaseDto) {
    return this.leasesService.create(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.leasesService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  update(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeaseDto,
  ) {
    return this.leasesService.update(orgId, id, dto);
  }

  @Post(':id/activate')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  activate(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.leasesService.activate(orgId, id);
  }

  @Post(':id/terminate')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  terminate(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.leasesService.terminate(orgId, id);
  }
}
