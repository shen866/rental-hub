import {
  Body,
  Controller,
  Delete,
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
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { TenantsService } from './tenants.service';

/** 租客管理接口（查看需 lease:view，增删改需 lease:manage） */
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  list(@OrgId() orgId: string, @Query('keyword') keyword?: string) {
    return this.tenantsService.list(orgId, keyword);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  create(@OrgId() orgId: string, @Body() dto: CreateTenantDto) {
    return this.tenantsService.create(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  async update(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
  ) {
    await this.tenantsService.update(orgId, id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.tenantsService.remove(orgId, id);
    return { success: true };
  }
}
