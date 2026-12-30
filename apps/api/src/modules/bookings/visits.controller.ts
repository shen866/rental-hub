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
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { User } from '../identity/entities/user.entity';

import {
  VisitDto,
  VisitInputDto,
  VisitQueryDto,
  UpdateVisitDto,
} from './dto/visit.dto';
import { VisitsService } from './visits.service';
@ApiTags('Bookings')
@SessionScope('account')
@Authenticated()
@Controller('staff/auth/visits')
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}
  @Get()
  @ApiOperation({ summary: '查询本人预约和有权查看的历史带看' })
  @ApiOkResponse({ type: PaginatedResponse(VisitDto) })
  list(@Query() query: VisitQueryDto, @CurrentUser() user: User) {
    return this.visits.list(query, user);
  }
  @Post()
  @ApiOperation({ summary: '登记带看，不保留房间' })
  @ApiCreatedResponse({ type: SuccessResponseDto })
  create(@Body() dto: VisitInputDto, @CurrentUser() user: User) {
    return this.visits.save(dto, user);
  }
  @Patch(':id')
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
