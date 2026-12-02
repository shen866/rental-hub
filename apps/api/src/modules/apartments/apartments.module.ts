import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from '../leases/entities/lease.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { WorkOrderAvailabilityDataModule } from '../work-orders/work-order-availability-data.module';
import { ApartmentsController } from './apartments.controller';
import { ApartmentsService } from './apartments.service';
import { Apartment } from './entities/apartment.entity';
import { Meter } from './entities/meter.entity';
import { Room } from './entities/room.entity';
import { MetersService } from './meters.service';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';
import { RoomLifecycleService } from './services/room-lifecycle.service';

@Module({
  imports: [
    WorkOrderAvailabilityDataModule,
    TypeOrmModule.forFeature([Apartment, Room, Meter, Lease, MasterLease]),
  ],
  controllers: [ApartmentsController, RoomsController],
  providers: [
    ApartmentsService,
    RoomsService,
    MetersService,
    RoomLifecycleService,
  ],
  exports: [
    RoomsService,
    ApartmentsService,
    MetersService,
    RoomLifecycleService,
  ],
})
export class ApartmentsModule {}
