import { MeterReading } from './entities/meter-reading.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkOrderAvailabilityDataModule } from '../work-orders/work-order-availability-data.module';
import { ApartmentsService } from './apartments.service';
import { Apartment } from './entities/apartment.entity';
import { Meter } from './entities/meter.entity';
import { Room } from './entities/room.entity';
import { MetersService } from './meters.service';
import { RoomRecordsService } from './room-records.service';
import { PropertyRoomRecords } from './services/property-room-records';

@Module({
  imports: [
    WorkOrderAvailabilityDataModule,
    TypeOrmModule.forFeature([Apartment, Room, Meter, MeterReading]),
  ],
  providers: [
    ApartmentsService,
    RoomRecordsService,
    MetersService,
    PropertyRoomRecords,
  ],
  exports: [
    RoomRecordsService,
    ApartmentsService,
    MetersService,
    PropertyRoomRecords,
  ],
})
export class ApartmentsModule {}
