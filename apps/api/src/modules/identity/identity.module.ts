import { ApartmentSessionService } from './apartment-session.service';
import { AccountAccessController } from './account-access.controller';
import { PlatformController } from './platform.controller';
import { ApartmentAdminController } from './apartment-admin.controller';
import { PlatformService } from './platform.service';
import { ApartmentTeamService } from './apartment-team.service';
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { RolesService } from './roles.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuditModule, TypeOrmModule.forFeature([User])],
  controllers: [
    UsersController,
    AccountAccessController,
    PlatformController,
    ApartmentAdminController,
  ],
  providers: [
    PlatformService,
    ApartmentTeamService,
    UsersService,
    RolesService,
    ApartmentSessionService,
  ],
  exports: [UsersService, RolesService, ApartmentSessionService],
})
export class IdentityModule {}
