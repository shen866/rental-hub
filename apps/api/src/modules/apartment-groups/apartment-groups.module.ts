import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ApartmentGroupsController } from './apartment-groups.controller';
import { ApartmentGroupsService } from './apartment-groups.service';

@Module({
  imports: [IdentityModule],
  controllers: [ApartmentGroupsController],
  providers: [ApartmentGroupsService],
  exports: [ApartmentGroupsService],
})
export class ApartmentGroupsModule {}
