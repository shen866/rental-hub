import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { CreateProviderDto } from './dto/create-provider.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { ProvidersService } from './providers.service';

/** LLM 提供商管理接口 */
@ApiTags('Agent')
@ApiOrganizationId()
@Controller('providers')
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROVIDER_VIEW)
  @ApiOperation({ summary: '提供商列表' })
  list(@OrgId() orgId: string) {
    return this.providersService.list(orgId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PROVIDER_MANAGE)
  @ApiOperation({ summary: '创建提供商' })
  @ApiConflictResponse({ description: '提供商名称已存在' })
  create(@OrgId() orgId: string, @Body() dto: CreateProviderDto) {
    return this.providersService.create(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PROVIDER_VIEW)
  @ApiOperation({ summary: '提供商详情' })
  @ApiNotFoundResponse({ description: '提供商不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.providersService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PROVIDER_MANAGE)
  @ApiOperation({ summary: '更新提供商' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '提供商不存在' })
  @ApiConflictResponse({ description: '提供商名称已存在' })
  async update(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProviderDto,
  ) {
    await this.providersService.update(orgId, id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.PROVIDER_MANAGE)
  @ApiOperation({ summary: '删除提供商' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '提供商不存在' })
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.providersService.remove(orgId, id);
    return { success: true };
  }
}
