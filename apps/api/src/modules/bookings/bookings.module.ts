import { AuditModule } from '../audit/audit.module';
import { VisitsController } from './visits.controller';
import { VisitsService } from './visits.service';
import { RoomStateDataModule } from '../rental-properties/room-state-data.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Booking } from './entities/booking.entity';

@Module({
  imports: [
    AuditModule,
    RoomStateDataModule,
    RentalPropertiesModule,
    TypeOrmModule.forFeature([Booking]),
  ],
  controllers: [VisitsController, BookingsController],
  exports: [BookingsService],
  providers: [VisitsService, BookingsService],
})
export class BookingsModule {}
