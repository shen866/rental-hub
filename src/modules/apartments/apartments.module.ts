import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from '../leases/entities/lease.entity';
import { ApartmentsController } from './apartments.controller';
import { ApartmentsService } from './apartments.service';
import { Apartment } from './entities/apartment.entity';
import { Room } from './entities/room.entity';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [TypeOrmModule.forFeature([Apartment, Room, Lease])],
  controllers: [ApartmentsController, RoomsController],
  providers: [ApartmentsService, RoomsService],
  exports: [ApartmentsService, RoomsService],
})
export class ApartmentsModule {}
