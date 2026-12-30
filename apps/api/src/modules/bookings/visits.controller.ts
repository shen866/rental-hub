import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { User } from '../identity/entities/user.entity';
import { PERMISSIONS } from '../identity/permissions.constants';
import {
  VisitDto,
  VisitInputDto,
  VisitQueryDto,
  UpdateVisitDto,
} from './dto/visit.dto';
import { VisitsService } from './visits.service';
@ApiTags('Bookings')
@SessionScope('business')
@Controller('staff/visits')
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}
  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW, PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '按公寓查询带看与跟进记录' })
  @ApiOkResponse({ type: PaginatedResponse(VisitDto) })
  list(@Query() query: VisitQueryDto) {
    return this.visits.list(query);
  }
  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '登记带看，不保留房间' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  create(@Body() dto: VisitInputDto, @CurrentUser() user: User) {
    return this.visits.save(dto, user);
  }
  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.ROOM_VIEW)
  @ApiOperation({ summary: '改约、跟进或结束带看' })
  @ApiOkResponse({ type: SuccessResponseDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVisitDto,
    @CurrentUser() user: User,
  ) {
    return this.visits.save(dto, user, { id, dto });
  }
}
