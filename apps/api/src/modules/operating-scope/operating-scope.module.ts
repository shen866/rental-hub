import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ApartmentGroupsModule } from '../apartment-groups/apartment-groups.module';
import { OperatingScopeController } from './operating-scope.controller';
import { OperatingScopeService } from './operating-scope.service';

@Module({
  imports: [IdentityModule, ApartmentGroupsModule],
  controllers: [OperatingScopeController],
  providers: [OperatingScopeService],
  exports: [OperatingScopeService],
})
export class OperatingScopeModule {}
