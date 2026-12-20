import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { User } from '../../identity/entities/user.entity';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { MoveInDto, MoveInInputDto } from '../dto/move-in.dto';
import { MoveInService } from '../services/move-in.service';
@ApiTags('Leases')
@SessionScope('business')
@Controller('staff/leases/:id/move-in')
export class MoveInController {
  constructor(private readonly moves: MoveInService) {}
  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '查询入住交接记录' })
  @ApiOkResponse({ type: [MoveInDto] })
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.moves.list(id);
  }
  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '确认入住交接' })
  @ApiCreatedResponse({ type: MoveInDto })
  record(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveInInputDto,
    @CurrentUser() user: User,
  ) {
    return this.moves.record(id, dto.note, user.id);
  }
}
