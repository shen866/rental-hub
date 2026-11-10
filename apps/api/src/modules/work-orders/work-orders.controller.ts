import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { User } from '../identity/entities/user.entity';
import {
  AssignWorkOrderDto,
  CompleteWorkOrderDto,
  CreateWorkOrderDto,
} from './dto/work-order.dto';
import { WorkOrderStatus } from './entities/work-order.entity';
import { WorkOrdersService } from './work-orders.service';

@ApiTags('WorkOrders')
@Controller('staff/work-orders')
export class WorkOrdersController {
  constructor(private readonly workOrders: WorkOrdersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORK_ORDER_VIEW)
  list(
    @Query('status') status?: WorkOrderStatus,
    @Query('roomId') roomId?: string,
  ) {
    return this.workOrders.list(status, roomId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  create(@Body() dto: CreateWorkOrderDto, @CurrentUser() user: User) {
    return this.workOrders.create(dto, user.id);
  }

  @Post(':id/assign')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignWorkOrderDto,
  ) {
    return this.workOrders.assign(id, dto.assignee);
  }

  @Post(':id/complete')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  complete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteWorkOrderDto,
  ) {
    return this.workOrders.complete(id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.cancel(id);
  }
}
