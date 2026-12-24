import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { OperatingRecordDeletionService } from './operating-record-deletion.service';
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
  Post,
  HttpCode,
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
import { RoomStateService } from './room-state.service';
import { RoomStatePageDto, RoomStateQueryDto } from './dto/room-state.dto';
import { RemoveRoomsDto } from './dto/apartment-room.dto';
import { RoomsService } from './rooms.service';

/** 房间管理接口 */
@ApiTags('Rooms')
@SessionScope('business')
@Controller('staff/rooms')
export class RoomsController {
  constructor(
    private readonly deletion: OperatingRecordDeletionService,
    private readonly states: RoomStateService,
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

  @Get('states')
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '按房间分页查询当前房态或业务日时间轴' })
  @ApiOkResponse({ type: RoomStatePageDto })
  statesByDay(@Query() query: RoomStateQueryDto, @CurrentUser() user: User) {
    return this.states.list(query, user.role?.permissions ?? []);
  }

  @Post('batch-delete')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({
    summary: '永久删除选中房间及其下游记录，任一房间不存在时全部回滚',
  })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  async removeBatch(@Body() dto: RemoveRoomsDto, @CurrentUser() user: User) {
    await this.deletion.removeRooms(dto.roomIds, user.id);
    return { success: true };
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
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '永久删除房间及其下游记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.removeRooms([id], user.id);
    return { success: true };
  }
}
