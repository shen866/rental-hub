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
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import {
  ListOptionDto,
  ListOptionsResponse,
} from '../../common/dto/list-option.dto';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import { ApartmentsService } from './apartments.service';
import { BatchCreateRoomsDto } from './dto/batch-create-rooms.dto';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { ListApartmentOptionsQueryDto } from './dto/list-apartment-options-query.dto';
import { ListApartmentsQueryDto } from './dto/list-apartments-query.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import { UpdateApartmentOperationStatusDto } from './dto/update-apartment-operation-status.dto';
import { Apartment } from './entities/apartment.entity';
import { RoomsService } from './rooms.service';

/** 公寓管理接口 */
@ApiTags('Apartments')
@Controller('staff/apartments')
export class ApartmentsController {
  constructor(
    private readonly apartmentsService: ApartmentsService,
    private readonly roomsService: RoomsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '公寓列表（服务端分页；可按状态/关键词筛选）' })
  @ApiOkResponse({ type: PaginatedResponse(Apartment) })
  list(@Query() query: ListApartmentsQueryDto) {
    return this.apartmentsService.list(query);
  }

  @Get('options')
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '公寓字典（下拉框/筛选器用，仅 id + name）' })
  @ApiOkResponse({ type: ListOptionsResponse(ListOptionDto) })
  listOptions(@Query() query: ListApartmentOptionsQueryDto) {
    return this.apartmentsService.listOptions(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '创建公寓' })
  @ApiConflictResponse({ description: '公寓名称已存在' })
  create(@Body() dto: CreateApartmentDto) {
    return this.apartmentsService.create(dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '公寓详情' })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.apartmentsService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '更新公寓' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  @ApiConflictResponse({ description: '公寓名称已存在' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateApartmentDto,
  ) {
    await this.apartmentsService.update(id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '删除公寓' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  @ApiBadRequestResponse({ description: '公寓内存在生效中的租约，无法删除' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.apartmentsService.remove(id);
    return { success: true };
  }

  /** 批量创建房间（重复房间号自动跳过） */
  @Post(':id/rooms/batch')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '批量创建房间（重复房间号自动跳过）' })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  batchCreateRooms(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BatchCreateRoomsDto,
  ) {
    return this.roomsService.batchCreate(id, dto.rooms);
  }

  /** 确认公寓实际交付 */
  @Post(':id/deliver')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '确认公寓实际交付' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiBadRequestResponse({ description: '当前公寓状态不允许确认交付' })
  async deliver(@Param('id', ParseUUIDPipe) id: string) {
    await this.apartmentsService.deliver(id);
    return { success: true };
  }

  /** 切换公寓物业经营状态（正常 / 装修中） */
  @Patch(':id/operation-status')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '更新公寓物业经营状态' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiBadRequestResponse({ description: '当前公寓状态不允许切换经营状态' })
  async updateOperationStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateApartmentOperationStatusDto,
  ) {
    await this.apartmentsService.updateOperationStatus(id, dto.operationStatus);
    return { success: true };
  }
}
