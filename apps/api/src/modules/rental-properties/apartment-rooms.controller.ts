import { Controller, Get, Query, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import type { ApartmentActor } from '../identity';
import { ApartmentRoomsService } from './apartment-rooms.service';
import {
  ApartmentRoomDto,
  ApartmentRoomQueryDto,
} from './dto/apartment-room.dto';

@ApiTags('ApartmentRooms')
@ApiBearerAuth()
@SessionScope('apartment')
@Controller('staff/apartment-admin/rooms')
export class ApartmentRoomsController {
  constructor(private readonly rooms: ApartmentRoomsService) {}
  @Get()
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '当前公寓房间及目标租金' })
  @ApiOkResponse({ type: PaginatedResponse(ApartmentRoomDto) })
  list(
    @CurrentUser() actor: ApartmentActor,
    @Query() query: ApartmentRoomQueryDto,
  ) {
    return this.rooms.list(actor, query);
  }
  @Get(':id')
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '当前公寓房间详情' })
  @ApiOkResponse({ type: ApartmentRoomDto })
  detail(
    @CurrentUser() actor: ApartmentActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rooms.detail(actor, id);
  }
}
