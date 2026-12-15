import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { OperatingRecordDeletionService } from './operating-record-deletion.service';
import { RentalPropertiesService } from './rental-properties.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/entities/user.entity';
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
import {
  ListOptionDto,
  ListOptionsResponse,
} from '../../common/dto/list-option.dto';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { hasPermission, PERMISSIONS } from '../identity/permissions.constants';
import {
  ApartmentsService,
  BatchCreateRoomsDto,
  CreateApartmentDto,
  ListApartmentOptionsQueryDto,
  SearchApartmentOptionsQueryDto,
  SearchApartmentOptionsResultDto,
  ListApartmentsQueryDto,
  UpdateApartmentDto,
} from '../apartments';
import { Apartment } from '../apartments/entities/apartment.entity';
import { RoomsService } from './rooms.service';

/** 公寓管理接口 */
@ApiTags('Apartments')
@SessionScope('business')
@Controller('staff/apartments')
export class ApartmentsController {
  constructor(
    private readonly deletion: OperatingRecordDeletionService,
    private readonly rental: RentalPropertiesService,
    private readonly apartmentsService: ApartmentsService,
    private readonly roomsService: RoomsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '公寓列表（服务端分页；可按状态/关键词筛选）' })
  @ApiOkResponse({ type: PaginatedResponse(Apartment) })
  list(@Query() query: ListApartmentsQueryDto) {
    return this.rental.listApartments(query);
  }

  @Get('options')
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '公寓字典（下拉框/筛选器用，仅 id + name）' })
  @ApiOkResponse({ type: ListOptionsResponse(ListOptionDto) })
  listOptions(@Query() query: ListApartmentOptionsQueryDto) {
    return this.apartmentsService.listOptions(query);
  }

  @Get('options/search')
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '按名称搜索公寓，按游标滚动加载' })
  @ApiOkResponse({ type: SearchApartmentOptionsResultDto })
  searchOptions(@Query() query: SearchApartmentOptionsQueryDto) {
    return this.apartmentsService.searchOptions(query);
  }

  @SessionScope('legacy')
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
  getById(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.rental.getApartment(
      id,
      hasPermission(user.role?.permissions ?? [], PERMISSIONS.LANDLORD_VIEW),
    );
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

  @SessionScope('legacy')
  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '永久删除公寓及其下游记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.remove('apartment', id, user.id);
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
}
