import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Booking } from './entities/booking.entity';

@Module({
  imports: [RentalPropertiesModule, TypeOrmModule.forFeature([Booking])],
  controllers: [BookingsController],
  exports: [BookingsService],
  providers: [BookingsService],
})
export class BookingsModule {}
