import {
  BookingEventDto,
  ReserveRoomDto,
  ChangeBookingDto,
  RefundBookingDto,
} from './dto/change-booking.dto';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { ApiOperation } from '@nestjs/swagger';
import { OperatingRecordDeletionService } from '../rental-properties';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/entities/user.entity';
import { RequireAny } from '../../common/decorators/require-any-permissions.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResponse } from '../../common/dto/paginated-result.dto';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { SuccessResponseDto } from '../../common/dto/success-response.dto';
import { PERMISSIONS } from '../identity/permissions.constants';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { Booking } from './entities/booking.entity';

@ApiTags('Bookings')
@SessionScope('business')
@Controller('staff/bookings')
export class BookingsController {
  constructor(
    private readonly deletion: OperatingRecordDeletionService,
    private readonly bookings: BookingsService,
  ) {}

  @Get(':id/history')
  @RequireAny(PERMISSIONS.LEASE_VIEW, PERMISSIONS.LEASE_MANAGE)
  @ApiOkResponse({ type: [BookingEventDto] })
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.bookings.history(id);
  }

  @Get()
  @RequireAny(PERMISSIONS.LEASE_VIEW, PERMISSIONS.LEASE_MANAGE)
  @ApiOkResponse({ type: PaginatedResponse(Booking) })
  list(@Query() query: ListBookingsQueryDto) {
    return this.bookings.list(query);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.PAYMENT_COLLECT)
  @ApiCreatedResponse({ type: Booking })
  create(@Body() dto: CreateBookingDto, @CurrentUser() user: User) {
    return this.bookings.create(dto, user.id);
  }

  @Post('reserve')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiCreatedResponse({ type: Booking })
  reserve(@Body() input: ReserveRoomDto, @CurrentUser() user: User) {
    const {
      contactName,
      phone,
      checkInDate,
      note,
      roomId,
      requestId,
      visitId,
    } = input;
    return this.bookings.create(
      { contactName, phone, checkInDate, note, roomId, requestId, visitId },
      user.id,
    );
  }
  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOkResponse({ type: SuccessResponseDto })
  change(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ChangeBookingDto,
    @CurrentUser() user: User,
  ) {
    return this.bookings.change(id, input, user.id);
  }

  @Patch(':id/refund')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE, PERMISSIONS.PAYMENT_REFUND)
  @ApiOperation({ summary: '确认原路全额退还已收定金并释放预订' })
  @ApiOkResponse({ type: SuccessResponseDto })
  refund(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RefundBookingDto,
    @CurrentUser() user: User,
  ) {
    return this.bookings.refund(id, input, user.id);
  }

  @Patch(':id/close')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOkResponse({ type: SuccessResponseDto })
  async close(@Param('id', ParseUUIDPipe) id: string) {
    await this.bookings.close(id);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.DATA_PURGE)
  @ApiOperation({ summary: '永久删除预订及其下游记录' })
  @ApiOkResponse({ type: SuccessResponseDto })
  @ApiNotFoundResponse({ description: '预订不存在' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    await this.deletion.remove('booking', id, user.id);
    return { success: true };
  }
}
