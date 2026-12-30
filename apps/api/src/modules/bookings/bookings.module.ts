import { AuditModule } from '../audit/audit.module';
import { VisitsController } from './visits.controller';
import { VisitsService } from './visits.service';
import { IdentityModule } from '../identity/identity.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Booking } from './entities/booking.entity';

@Module({
  imports: [
    AuditModule,
    IdentityModule,
    RentalPropertiesModule,
    TypeOrmModule.forFeature([Booking]),
  ],
  controllers: [VisitsController, BookingsController],
  exports: [BookingsService],
  providers: [VisitsService, BookingsService],
})
export class BookingsModule {}
