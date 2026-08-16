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
import { CreateLandlordDto } from './dto/create-landlord.dto';
import { UpdateLandlordDto } from './dto/update-landlord.dto';
import { LandlordsService } from './landlords.service';

/** 房东管理接口（查看需 landlord:view，增删改需 landlord:manage） */
@ApiTags('Landlords')
@ApiOrganizationId()
@Controller('landlords')
export class LandlordsController {
  constructor(private readonly landlordsService: LandlordsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LANDLORD_VIEW)
  @ApiOperation({ summary: '房东列表（keyword 按姓名/手机号模糊搜索）' })
  list(@OrgId() orgId: string, @Query('keyword') keyword?: string) {
    return this.landlordsService.list(orgId, keyword);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LANDLORD_MANAGE)
  @ApiOperation({ summary: '创建房东' })
  @ApiConflictResponse({ description: '该手机号的房东已存在' })
  create(@OrgId() orgId: string, @Body() dto: CreateLandlordDto) {
    return this.landlordsService.create(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LANDLORD_VIEW)
  @ApiOperation({ summary: '房东详情' })
  @ApiNotFoundResponse({ description: '房东不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.landlordsService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LANDLORD_MANAGE)
  @ApiOperation({ summary: '更新房东' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房东不存在' })
  @ApiConflictResponse({ description: '该手机号的房东已存在' })
  async update(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLandlordDto,
  ) {
    await this.landlordsService.update(orgId, id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.LANDLORD_MANAGE)
  @ApiOperation({ summary: '删除房东' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房东不存在' })
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.landlordsService.remove(orgId, id);
    return { success: true };
  }
}
