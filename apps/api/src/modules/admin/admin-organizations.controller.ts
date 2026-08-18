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
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireSystemPermission } from '../../common/decorators/require-system-permission.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { SYSTEM_PERMISSIONS } from '../../common/system-permissions';
import { AdminOrganizationsService } from './admin-organizations.service';
import { AdminCreateOrganizationDto } from './dto/admin-create-organization.dto';
import { AdminListOrganizationsQueryDto } from './dto/admin-list-organizations-query.dto';
import { AdminUpdateOrganizationDto } from './dto/admin-update-organization.dto';

/** 平台组织管理接口 */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin/organizations')
export class AdminOrganizationsController {
  constructor(
    private readonly adminOrganizationsService: AdminOrganizationsService,
  ) {}

  @Get()
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW)
  @ApiOperation({ summary: '全部组织列表（含套餐与用量概览）' })
  listOrganizations(@Query() query: AdminListOrganizationsQueryDto) {
    return this.adminOrganizationsService.listOrganizations(query);
  }

  @Post()
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_MANAGE)
  @ApiOperation({ summary: '代建组织（owner 手机号未注册则自动开户）' })
  createOrganization(@Body() dto: AdminCreateOrganizationDto) {
    return this.adminOrganizationsService.createOrganization(dto);
  }

  @Get(':id')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW)
  @ApiOperation({ summary: '组织详情（含用量统计）' })
  @ApiNotFoundResponse({ description: '组织不存在' })
  getOrganizationDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminOrganizationsService.getOrganizationDetail(id);
  }

  @Patch(':id')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_MANAGE)
  @ApiOperation({ summary: '更新组织（名称/状态/套餐）' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '组织或套餐不存在' })
  async updateOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminUpdateOrganizationDto,
  ) {
    await this.adminOrganizationsService.updateOrganization(id, dto);
    return { success: true };
  }

  @Get(':id/members')
  @RequireSystemPermission(SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW)
  @ApiOperation({ summary: '组织成员列表（平台视角）' })
  @ApiNotFoundResponse({ description: '组织不存在' })
  listMembers(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminOrganizationsService.listMembers(id);
  }
}
