import {
  Controller,
  Get,
  Post,
  Patch,
  Query,
  Body,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import type { ApartmentActor } from '../identity';
import { ApartmentRoomsService } from './apartment-rooms.service';
import {
  ApartmentRoomDto,
  ApartmentRoomQueryDto,
  RoomNumberDto,
  RoomRentsDto,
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
  @Post()
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '在当前公寓建房' })
  @ApiCreatedResponse({ type: ApartmentRoomDto })
  create(@CurrentUser() actor: ApartmentActor, @Body() dto: RoomNumberDto) {
    return this.rooms.create(actor, dto.roomNo);
  }
  @Patch('rents')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '批量设置当前公寓挂牌目标价' })
  @ApiOkResponse({ type: SuccessResponseDto })
  updateRents(@CurrentUser() actor: ApartmentActor, @Body() dto: RoomRentsDto) {
    return this.rooms.updateRents(actor, dto);
  }
}
