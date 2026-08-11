import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { ApartmentsService } from './apartments.service';
import { BatchCreateRoomsDto } from './dto/batch-create-rooms.dto';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import { RoomsService } from './rooms.service';

/** 公寓管理接口 */
@Controller('apartments')
export class ApartmentsController {
  constructor(
    private readonly apartmentsService: ApartmentsService,
    private readonly roomsService: RoomsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  list(@OrgId() orgId: string) {
    return this.apartmentsService.list(orgId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  create(@OrgId() orgId: string, @Body() dto: CreateApartmentDto) {
    return this.apartmentsService.create(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.apartmentsService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  async update(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateApartmentDto,
  ) {
    await this.apartmentsService.update(orgId, id, dto);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.apartmentsService.remove(orgId, id);
    return { success: true };
  }

  /** 批量创建房间（重复房间号自动跳过） */
  @Post(':id/rooms/batch')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  batchCreateRooms(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BatchCreateRoomsDto,
  ) {
    return this.roomsService.batchCreate(orgId, id, dto.rooms);
  }
}
