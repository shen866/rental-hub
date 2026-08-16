import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { UpdateRoomDto } from './dto/update-room.dto';
import { RoomsService } from './rooms.service';

/** 房间管理接口 */
@ApiTags('Rooms')
@ApiOrganizationId()
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '房间列表' })
  list(@OrgId() orgId: string) {
    return this.roomsService.list(orgId);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '房间详情' })
  @ApiNotFoundResponse({ description: '房间不存在' })
  getById(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.roomsService.getById(orgId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.ROOM_MANAGE)
  @ApiOperation({ summary: '更新房间' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  @ApiConflictResponse({ description: '房间号已存在' })
  @ApiBadRequestResponse({
    description: '已租房间不能直接改为空置，请先办理退租',
  })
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
  @ApiOperation({ summary: '删除房间' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '房间不存在' })
  @ApiBadRequestResponse({ description: '该房间存在生效中的租约，无法删除' })
  async remove(@OrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.roomsService.remove(orgId, id);
    return { success: true };
  }
}
