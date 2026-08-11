import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { UpdateRoomDto } from './dto/update-room.dto';
import { RoomsService } from './rooms.service';

/** 房间管理接口 */
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  list(@OrgId() orgId: string) {
    return this.roomsService.list(orgId);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.roomsService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  async update(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoomDto,
  ) {
    await this.roomsService.update(orgId, id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.roomsService.remove(orgId, id);
    return { success: true };
  }
}
