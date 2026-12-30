import { TransactionalSuccessAudit } from '../audit';
import {
  ApartmentImpactDto,
  ApartmentRemovalDto,
} from './dto/apartment-removal.dto';
import { OperatingRecordDeletionService } from './operating-record-deletion.service';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { RentalPropertiesService } from './rental-properties.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/entities/user.entity';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { hasPermission, PERMISSIONS } from '../identity/permissions.constants';
import {
  ApartmentsService,
  BatchCreateRoomsDto,
  UpdateApartmentDto,
} from '../apartments';
import { ApartmentRoomsService } from './apartment-rooms.service';
import {
  ApartmentRoomDto,
  RoomNumberDto,
  RoomRentsDto,
} from './dto/apartment-room.dto';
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
    private readonly apartmentRooms: ApartmentRoomsService,
    private readonly roomsService: RoomsService,
  ) {}

  @Get(':id/removal')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOkResponse({ type: ApartmentImpactDto })
  removal(@Param('id', ParseUUIDPipe) id: string) {
    return this.deletion.previewApartment(id);
  }

  @TransactionalSuccessAudit(true)
  @Post(':id/remove-mistake')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiCreatedResponse({ type: SuccessResponseDto })
  async removeMistake(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ApartmentRemovalDto,
    @CurrentUser() user: User,
  ) {
    await this.deletion.purgeApartment(id, input, user.id);
    return { success: true };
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
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateApartmentDto,
  ) {
    await this.apartmentsService.update(id, dto);
    return { success: true };
  }

  @Post(':id/rooms')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '新增单间并重算公寓成本分摊' })
  @ApiCreatedResponse({ type: ApartmentRoomDto })
  @ApiConflictResponse({ description: '房间号已存在' })
  createRoom(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RoomNumberDto,
    @CurrentUser() user: User,
  ) {
    return this.apartmentRooms.create(id, dto.roomNo, user.id);
  }

  @Patch(':id/rooms/rents')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '批量设置同一公寓房间的挂牌月租、户型、面积与朝向' })
  @ApiOkResponse({ type: SuccessResponseDto })
  updateRoomRents(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RoomRentsDto,
    @CurrentUser() user: User,
  ) {
    return this.apartmentRooms.updateRents(id, dto, user.id);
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
