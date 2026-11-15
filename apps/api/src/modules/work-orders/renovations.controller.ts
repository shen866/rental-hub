import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { User } from '../identity/entities/user.entity';
import { CreateRenovationDto } from './dto/create-renovation.dto';
import { Renovation, RenovationStatus } from './entities/renovation.entity';
import { RenovationsService } from './services/renovations.service';

@ApiTags('Renovations')
@Controller('staff/renovations')
export class RenovationsController {
  constructor(private readonly renovations: RenovationsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORK_ORDER_VIEW)
  @ApiOkResponse({ type: [Renovation] })
  list(@Query('apartmentId') apartmentId?: string) {
    return this.renovations.list(apartmentId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: Renovation })
  create(@Body() dto: CreateRenovationDto, @CurrentUser() user: User) {
    return this.renovations.create(dto, user.id);
  }

  @Post(':id/start')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: Renovation })
  start(@Param('id', ParseUUIDPipe) id: string) {
    return this.renovations.start(id);
  }

  @Post(':id/complete')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: Renovation })
  complete(@Param('id', ParseUUIDPipe) id: string) {
    return this.renovations.finish(id, RenovationStatus.COMPLETED);
  }

  @Post(':id/cancel')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: Renovation })
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.renovations.finish(id, RenovationStatus.CANCELLED);
  }
}
