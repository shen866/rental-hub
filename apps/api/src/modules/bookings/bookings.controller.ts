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
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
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
@Controller('staff/bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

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

  @Patch(':id/close')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOkResponse({ type: SuccessResponseDto })
  async close(@Param('id', ParseUUIDPipe) id: string) {
    await this.bookings.close(id);
    return { success: true };
  }
}
