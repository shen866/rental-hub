import { PropertyDataModule } from '../apartments/property-data.module';
import { MasterLeaseDataModule } from '../master-leases/master-lease-data.module';
import { RoomStateDataModule } from './room-state-data.module';
import { IdentityModule } from '../identity/identity.module';
import { ApartmentRoomsController } from './apartment-rooms.controller';
import { ApartmentRoomsService } from './apartment-rooms.service';
import { AuditModule } from '../audit/audit.module';
import { OperatingRecordDeletionService } from './operating-record-deletion.service';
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
    PropertyDataModule,
    MasterLeaseDataModule,
    IdentityModule,
    RoomStateDataModule,
    ApartmentsModule,
    AuditModule,
    TypeOrmModule.forFeature([Room]),
    WorkOrderAvailabilityDataModule,
  ],
  controllers: [
    ApartmentsController,
    RoomsController,
    ApartmentRoomsController,
  ],
  providers: [
    ApartmentRoomsService,
    RoomsService,
    RoomLifecycleService,
    RentalPropertiesService,
    OperatingRecordDeletionService,
  ],
  exports: [
    RoomStateDataModule,
    RoomsService,
    RoomLifecycleService,
    ApartmentsModule,
    OperatingRecordDeletionService,
  ],
})
export class RentalPropertiesModule {}
