import { RenovationDataModule } from '../work-orders/renovation-data.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from '../leases/entities/lease.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { ApartmentsController } from './apartments.controller';
import { ApartmentsService } from './apartments.service';
import { RoomLifecycleService } from './services/room-lifecycle.service';
import { Apartment } from './entities/apartment.entity';
import { Meter } from './entities/meter.entity';
import { Room } from './entities/room.entity';
import { MetersService } from './meters.service';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [
    RenovationDataModule,
    TypeOrmModule.forFeature([Apartment, Room, Meter, Lease, MasterLease]),
  ],
  controllers: [ApartmentsController, RoomsController],
  providers: [
    ApartmentsService,
    RoomsService,
    MetersService,
    RoomLifecycleService,
  ],
  exports: [ApartmentsService, MetersService, RoomLifecycleService],
})
export class ApartmentsModule {}
