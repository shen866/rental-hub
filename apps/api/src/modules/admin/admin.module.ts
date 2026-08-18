import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SystemPermissionGuard } from '../../common/guards/system-permission.guard';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Bill } from '../bills/entities/bill.entity';
import { Lease } from '../leases/entities/lease.entity';
import { OrgMember } from '../organizations/entities/org-member.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { Role } from '../organizations/entities/role.entity';
import { OrganizationsModule } from '../organizations/organizations.module';
import { User } from '../users/entities/user.entity';
import { UsersModule } from '../users/users.module';
import { AdminConfigsController } from './admin-configs.controller';
import { AdminOrganizationsController } from './admin-organizations.controller';
import { AdminOrganizationsService } from './admin-organizations.service';
import { AdminPlansController } from './admin-plans.controller';
import { AdminPresetRolesController } from './admin-preset-roles.controller';
import { AdminPresetRolesService } from './admin-preset-roles.service';
import { AdminSeedService } from './admin-seed.service';
import { AdminStatsController } from './admin-stats.controller';
import { AdminStatsService } from './admin-stats.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { Plan } from './entities/plan.entity';
import { SystemConfig } from './entities/system-config.entity';
import { PlansService } from './plans.service';
import { SystemConfigsService } from './system-configs.service';

/** 平台运营模块：跨租户的组织/用户/套餐/配置/用量管理 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Organization,
      OrgMember,
      Role,
      Plan,
      SystemConfig,
      User,
      Apartment,
      Lease,
      Bill,
    ]),
    UsersModule,
    OrganizationsModule,
  ],
  controllers: [
    AdminOrganizationsController,
    AdminUsersController,
    AdminPresetRolesController,
    AdminPlansController,
    AdminConfigsController,
    AdminStatsController,
  ],
  providers: [
    AdminOrganizationsService,
    AdminUsersService,
    AdminPresetRolesService,
    PlansService,
    SystemConfigsService,
    AdminStatsService,
    AdminSeedService,
    { provide: APP_GUARD, useClass: SystemPermissionGuard },
  ],
})
export class AdminModule {}
