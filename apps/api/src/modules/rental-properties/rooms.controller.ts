import { RentalPropertiesService } from './rental-properties.service';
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
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ListOptionsResponse } from '../../common/dto/list-option.dto';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import {
  ListRoomOptionsQueryDto,
  RoomOptionDto,
  ListRoomsQueryDto,
  UpdateRoomDto,
} from '../apartments';
import { Room } from '../apartments/entities/room.entity';
import { RoomsService } from './rooms.service';

/** 房间管理接口 */
@ApiTags('Rooms')
@Controller('staff/rooms')
export class RoomsController {
  constructor(
    private readonly rental: RentalPropertiesService,
    private readonly roomsService: RoomsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  @ApiOperation({
    summary: '房间列表（服务端分页；可按公寓/状态/关键词筛选）',
  })
  @ApiOkResponse({ type: PaginatedResponse(Room) })
  list(@Query() query: ListRoomsQueryDto) {
    return this.roomsService.list(query);
  }

  @Get('options')
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '房间字典（下拉框/筛选器用，含所属公寓）' })
  @ApiOkResponse({ type: ListOptionsResponse(RoomOptionDto) })
  listOptions(@Query() query: ListRoomOptionsQueryDto) {
    return this.roomsService.listOptions(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '房间详情' })
  @ApiNotFoundResponse({ description: '房间不存在' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.roomsService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '更新房间' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  @ApiConflictResponse({ description: '房间号已存在' })
  @ApiBadRequestResponse({
    description: '房态由业务流程更新，不能手动修改',
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoomDto,
  ) {
    await this.roomsService.update(id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '删除房间' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  @ApiBadRequestResponse({ description: '该房间存在生效中的租约，无法删除' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.rental.removeRoom(id);
    return { success: true };
  }
}
