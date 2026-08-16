import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from '../leases/entities/lease.entity';
import { ApartmentsController } from './apartments.controller';
import { ApartmentsService } from './apartments.service';
import { Apartment } from './entities/apartment.entity';
import { Meter } from './entities/meter.entity';
import { Room } from './entities/room.entity';
import { MetersController } from './meters.controller';
import { MetersService } from './meters.service';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [TypeOrmModule.forFeature([Apartment, Room, Meter, Lease])],
  controllers: [ApartmentsController, RoomsController, MetersController],
  providers: [ApartmentsService, RoomsService, MetersService],
  exports: [ApartmentsService, RoomsService, MetersService],
})
export class ApartmentsModule {}
