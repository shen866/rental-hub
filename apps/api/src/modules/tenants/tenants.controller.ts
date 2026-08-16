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
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { TenantsService } from './tenants.service';

/** 租客管理接口（查看需 lease:view，增删改需 lease:manage） */
@ApiTags('Tenants')
@ApiOrganizationId()
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租客列表（keyword 按姓名/手机号模糊搜索）' })
  list(@OrgId() orgId: string, @Query('keyword') keyword?: string) {
    return this.tenantsService.list(orgId, keyword);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '创建租客' })
  @ApiConflictResponse({ description: '该手机号的租客已存在' })
  create(@OrgId() orgId: string, @Body() dto: CreateTenantDto) {
    return this.tenantsService.create(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租客详情' })
  @ApiNotFoundResponse({ description: '租客不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '更新租客' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '租客不存在' })
  @ApiConflictResponse({ description: '该手机号的租客已存在' })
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
  @ApiOperation({ summary: '删除租客' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '租客不存在' })
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.tenantsService.remove(orgId, id);
    return { success: true };
  }
}
