import { OperatingRecordDeletionService } from '../rental-properties';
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
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/entities/user.entity';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import { CreateLandlordDto } from './dto/create-landlord.dto';
import { ListLandlordsQueryDto } from './dto/list-landlords-query.dto';
import { UpdateLandlordDto } from './dto/update-landlord.dto';
import { Landlord } from './entities/landlord.entity';
import { LandlordsService } from './landlords.service';

@ApiTags('Landlords')
@Controller('staff/landlords')
export class LandlordsController {
  constructor(
    private readonly deletion: OperatingRecordDeletionService,
    private readonly landlordsService: LandlordsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LANDLORD_VIEW)
  @ApiOperation({ summary: '房东列表（keyword 按姓名/手机号模糊搜索）' })
  @ApiOkResponse({ type: PaginatedResponse(Landlord) })
  list(@Query() query: ListLandlordsQueryDto) {
    return this.landlordsService.list(
      query.keyword,
      query.page,
      query.pageSize,
    );
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LANDLORD_MANAGE)
  @ApiOperation({ summary: '创建房东' })
  @ApiConflictResponse({ description: '该手机号的房东已存在' })
  create(@Body() dto: CreateLandlordDto, @CurrentUser() user: User) {
    return this.landlordsService.create(dto, user.id);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.LANDLORD_VIEW)
  @ApiOperation({ summary: '房东详情' })
  @ApiNotFoundResponse({ description: '房东不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.landlordsService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LANDLORD_MANAGE)
  @ApiOperation({ summary: '更新房东' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房东不存在' })
  @ApiConflictResponse({ description: '该手机号的房东已存在' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateLandlordDto,
  ) {
    await this.landlordsService.update(id, dto, user.id);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '永久删除房东及其下游记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房东不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.remove('landlord', id, user.id);
    return { success: true };
  }
}
