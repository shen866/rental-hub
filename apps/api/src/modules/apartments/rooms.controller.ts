import {
  Body,
  ForbiddenException,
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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/entities/user.entity';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ListOptionsResponse } from '../../common/dto/list-option.dto';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS, hasPermission } from '../identity/permissions.constants';
import {
  ListRoomOptionsQueryDto,
  RoomOptionDto,
} from './dto/list-room-options-query.dto';
import { ListRoomsQueryDto } from './dto/list-rooms-query.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import { Room } from './entities/room.entity';
import { RoomsService } from './rooms.service';

/** 房间管理接口 */
@ApiTags('Rooms')
@Controller('staff/rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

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
  @RequirePermissions(PERMISSIONS.ROOM_EDIT)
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
    @CurrentUser() user: User,
  ) {
    const changesTargetRent = dto.targetRent !== undefined;
    if (
      changesTargetRent &&
      !hasPermission(user.role?.permissions ?? [], PERMISSIONS.ROOM_MANAGE)
    )
      throw new ForbiddenException('修改目标租金需要房间管理权限');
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
    await this.roomsService.remove(id);
    return { success: true };
  }
}
