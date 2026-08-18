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
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../roles/permissions.constants';
import { CreateProviderDto } from './dto/create-provider.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { ProvidersService } from './providers.service';

/** LLM 提供商管理接口 */
@ApiTags('Agent')
@Controller('providers')
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROVIDER_VIEW)
  @ApiOperation({ summary: '提供商列表' })
  list() {
    return this.providersService.list();
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PROVIDER_MANAGE)
  @ApiOperation({ summary: '创建提供商' })
  @ApiConflictResponse({ description: '提供商名称已存在' })
  create(@Body() dto: CreateProviderDto) {
    return this.providersService.create(dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PROVIDER_VIEW)
  @ApiOperation({ summary: '提供商详情' })
  @ApiNotFoundResponse({ description: '提供商不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.providersService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PROVIDER_MANAGE)
  @ApiOperation({ summary: '更新提供商' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '提供商不存在' })
  @ApiConflictResponse({ description: '提供商名称已存在' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProviderDto,
  ) {
    await this.providersService.update(id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.PROVIDER_MANAGE)
  @ApiOperation({ summary: '删除提供商' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '提供商不存在' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.providersService.remove(id);
    return { success: true };
  }
}
