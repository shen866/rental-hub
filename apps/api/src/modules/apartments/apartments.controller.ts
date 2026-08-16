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
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiOrganizationId } from '../../common/decorators/api-organization-id.decorator';
import { OrgId } from '../../common/decorators/org-id.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../organizations/permissions.constants';
import { ApartmentsService } from './apartments.service';
import { BatchCreateRoomsDto } from './dto/batch-create-rooms.dto';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import { RoomsService } from './rooms.service';

/** 公寓管理接口 */
@ApiTags('Apartments')
@ApiOrganizationId()
@Controller('apartments')
export class ApartmentsController {
  constructor(
    private readonly apartmentsService: ApartmentsService,
    private readonly roomsService: RoomsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '公寓列表' })
  list(@OrgId() orgId: string) {
    return this.apartmentsService.list(orgId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '创建公寓' })
  @ApiConflictResponse({ description: '公寓名称已存在' })
  create(@OrgId() orgId: string, @Body() dto: CreateApartmentDto) {
    return this.apartmentsService.create(orgId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.APARTMENT_VIEW)
  @ApiOperation({ summary: '公寓详情' })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.apartmentsService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.APARTMENT_MANAGE)
  @ApiOperation({ summary: '更新公寓' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  @ApiConflictResponse({ description: '公寓名称已存在' })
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
  @ApiOperation({ summary: '删除公寓' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  @ApiBadRequestResponse({ description: '公寓内存在生效中的租约，无法删除' })
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.apartmentsService.remove(orgId, id);
    return { success: true };
  }

  /** 批量创建房间（重复房间号自动跳过） */
  @Post(':id/rooms/batch')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '批量创建房间（重复房间号自动跳过）' })
  @ApiNotFoundResponse({ description: '公寓不存在' })
  batchCreateRooms(
    @OrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BatchCreateRoomsDto,
  ) {
    return this.roomsService.batchCreate(orgId, id, dto.rooms);
  }
}
