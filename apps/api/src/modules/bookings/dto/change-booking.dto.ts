import { PickType } from '@nestjs/swagger';
import { IsInt, Min, IsNumber } from 'class-validator';
import { CreateBookingDto } from './create-booking.dto';
export class ChangeBookingDto extends PickType(CreateBookingDto, [
  'contactName',
  'phone',
  'checkInDate',
  'note',
] as const) {
  @IsInt() @Min(1) revision: number;
}
export class RefundBookingDto {
  @IsInt() @Min(1) revision: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
}

/** 不产生现金流水的房间预订。 */
export class ReserveRoomDto extends PickType(CreateBookingDto, [
  'contactName',
  'phone',
  'checkInDate',
  'note',
  'roomId',
  'requestId',
  'visitId',
] as const) {}

export class BookingEventDto {
  id: string;
  createdAt: Date;
  action: string;
  previous?: string;
  checkInDate?: string;
  note?: string;
}
