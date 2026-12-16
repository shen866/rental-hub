import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { OperatingRecordDeletionService } from '../rental-properties';
import { User } from '../identity/entities/user.entity';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import { ListTenantsQueryDto } from './dto/list-tenants-query.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { TenantListItemDto } from './dto/tenant-list-item.dto';
import { TenantsService } from './tenants.service';

/** 租客管理接口（查看需 lease:view，增删改需 lease:manage） */
@ApiTags('Tenants')
@SessionScope('business')
@Controller('staff/tenants')
export class TenantsController {
  constructor(
    private readonly deletion: OperatingRecordDeletionService,
    private readonly tenantsService: TenantsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租客列表（keyword 按姓名/手机号模糊搜索）' })
  @ApiOkResponse({ type: PaginatedResponse(TenantListItemDto) })
  list(@Query() query: ListTenantsQueryDto) {
    return this.tenantsService.list(
      query.keyword,
      query.page,
      query.pageSize,
      query.profileStatus,
    );
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租客详情' })
  @ApiNotFoundResponse({ description: '租客不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '更新租客' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '租客不存在' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
  ) {
    await this.tenantsService.update(id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '永久删除租客及其下游记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '租客不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.remove('tenant', id, user.id);
    return { success: true };
  }
}
