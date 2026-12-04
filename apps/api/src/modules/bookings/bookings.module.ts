import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { BillsModule } from '../bills/bills.module';
import { ApartmentsModule } from '../apartments/apartments.module';
import { Booking } from './entities/booking.entity';

@Module({
  imports: [BillsModule, ApartmentsModule, TypeOrmModule.forFeature([Booking])],
  controllers: [BookingsController],
  exports: [BookingsService],
  providers: [BookingsService],
})
export class BookingsModule {}
