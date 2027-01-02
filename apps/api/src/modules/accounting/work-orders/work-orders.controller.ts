import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import {
  ApiOperation,
  ApiNotFoundResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { OperatingRecordDeletionService } from '../../rental-properties';
import { SuccessResponseDto } from '../../../common/dto/success-response.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../../common/dto/paginated-result.dto';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { User } from '../../identity/entities/user.entity';
import {
  RecordRepairDto,
  CompleteWorkOrderDto,
  CreateWorkOrderDto,
  ListWorkOrdersQueryDto,
  TransferWorkOrderDto,
  WorkOrderDto,
  WorkOrdersService,
} from '../../work-orders';
import { AcceptWorkOrderService } from '../accept-work-order.service';
import { WorkOrderListService } from './work-order-list.service';

@ApiTags('WorkOrders')
@SessionScope('business')
@Controller('staff/work-orders')
export class WorkOrdersController {
  constructor(
    private readonly deletion: OperatingRecordDeletionService,
    private readonly workOrders: WorkOrdersService,
    private readonly acceptance: AcceptWorkOrderService,
    private readonly listing: WorkOrderListService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORK_ORDER_VIEW)
  @ApiOkResponse({ type: PaginatedResponse(WorkOrderDto) })
  list(@Query() query: ListWorkOrdersQueryDto) {
    return this.listing.list(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.WORK_ORDER_MANAGE)
  @ApiCreatedResponse({ type: WorkOrderDto })
  create(@Body() dto: CreateWorkOrderDto, @CurrentUser() user: User) {
    return this.workOrders.create(dto, user);
  }

  @Post('repairs')
  @RequirePermissions(
    PERMISSIONS.WORK_ORDER_MANAGE,
    PERMISSIONS.WORK_ORDER_ACCEPT,
  )
  @ApiCreatedResponse({ type: WorkOrderDto })
  recordRepair(@Body() dto: RecordRepairDto, @CurrentUser() user: User) {
    return this.acceptance.recordRepair(dto, user);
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
  @RequirePermissions(PERMISSIONS.WORK_ORDER_ACCEPT)
  @ApiCreatedResponse({ type: WorkOrderDto })
  accept(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.acceptance.accept(id, user.id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '永久删除工单及其下游记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '工单不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.remove('workOrder', id, user.id);
    return { success: true };
  }
}
