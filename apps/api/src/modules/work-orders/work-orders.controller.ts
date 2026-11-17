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
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import { User } from '../identity/entities/user.entity';
import {
  CompleteWorkOrderDto,
  CreateWorkOrderDto,
  ListWorkOrdersQueryDto,
  TransferWorkOrderDto,
  WorkOrderDto,
} from './dto/work-order.dto';
import { WorkOrdersService } from './work-orders.service';

@ApiTags('WorkOrders')
@Controller('staff/work-orders')
export class WorkOrdersController {
  constructor(private readonly workOrders: WorkOrdersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORK_ORDER_VIEW)
  @ApiOkResponse({ type: PaginatedResponse(WorkOrderDto) })
  list(@Query() query: ListWorkOrdersQueryDto) {
    return this.workOrders.list(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: WorkOrderDto })
  create(@Body() dto: CreateWorkOrderDto, @CurrentUser() user: User) {
    return this.workOrders.create(dto, user);
  }

  @Post(':id/transfer')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: WorkOrderDto })
  transfer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferWorkOrderDto,
  ) {
    return this.workOrders.transfer(id, dto.assigneeId);
  }

  @Post(':id/complete')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: WorkOrderDto })
  complete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteWorkOrderDto,
  ) {
    return this.workOrders.complete(id, dto);
  }

  @Post(':id/accept')
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: WorkOrderDto })
  accept(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.workOrders.accept(id, user.id);
  }
}
