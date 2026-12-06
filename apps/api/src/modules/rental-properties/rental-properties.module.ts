import { TypeOrmModule } from '@nestjs/typeorm';
import { Room } from '../apartments/entities/room.entity';
import { WorkOrderAvailabilityDataModule } from '../work-orders/work-order-availability-data.module';
import { RoomLifecycleService } from './room-lifecycle.service';
import { RoomsService } from './rooms.service';
import { Module } from '@nestjs/common';
import { ApartmentsModule } from '../apartments/apartments.module';
import { ApartmentsController } from './apartments.controller';
import { RoomsController } from './rooms.controller';
import { RentalPropertiesService } from './rental-properties.service';
@Module({
  imports: [
    ApartmentsModule,
    TypeOrmModule.forFeature([Room]),
    WorkOrderAvailabilityDataModule,
  ],
  controllers: [ApartmentsController, RoomsController],
  providers: [RoomsService, RoomLifecycleService, RentalPropertiesService],
  exports: [RoomsService, RoomLifecycleService, ApartmentsModule],
})
export class RentalPropertiesModule {}
