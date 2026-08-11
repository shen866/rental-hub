import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrgContextGuard } from '../../common/guards/org-context.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { UsersModule } from '../users/users.module';
import { OrgMember } from './entities/org-member.entity';
import { Organization } from './entities/organization.entity';
import { Role } from './entities/role.entity';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { RolesService } from './roles.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Organization, Role, OrgMember]),
    UsersModule,
  ],
  controllers: [OrganizationsController],
  providers: [
    OrganizationsService,
    RolesService,
    { provide: APP_GUARD, useClass: OrgContextGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
  exports: [OrganizationsService, RolesService],
})
export class OrganizationsModule {}
