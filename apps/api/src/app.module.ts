import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import appConfig from './config/app.config';
import { SystemReadyGuard } from './common/guards/system-ready.guard';
import { EventsModule } from './modules/events/events.module';
import databaseConfig from './config/database.config';
import { validateEnv } from './config/env.validation';
import { ApartmentsModule } from './modules/apartments/apartments.module';
import { AuthModule } from './modules/auth/auth.module';
import { BillsModule } from './modules/bills/bills.module';
import { CheckoutsModule } from './modules/checkouts/checkouts.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { LandlordsModule } from './modules/landlords/landlords.module';
import { LeasesModule } from './modules/leases/leases.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { MasterLeasesModule } from './modules/master-leases/master-leases.module';
import { RolesModule } from './modules/roles/roles.module';
import { BillingScheduleModule } from './modules/scheduling/billing-schedule.module';
import { LeaseLifecycleScheduleModule } from './modules/scheduling/lease-lifecycle-schedule.module';
import { ImportsModule } from './modules/imports/imports.module';
import { SetupModule } from './modules/setup/setup.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { DatabaseModule } from './shared/database/database.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      // 环境变量统一提升到 monorepo 根目录，与 web（Vite）共享同一份 .env.local / .env
      envFilePath: ['../../.env.local', '../../.env'],
      isGlobal: true,
      load: [appConfig, databaseConfig],
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60, limit: 120 }] }),
    DatabaseModule,
    EventsModule,
    HealthModule,
    UsersModule,
    AuthModule,
    RolesModule,
    SetupModule,
    ApartmentsModule,
    TenantsModule,
    BillsModule,
    LeasesModule,
    CheckoutsModule,
    LandlordsModule,
    MasterLeasesModule,
    ExpensesModule,
    LedgerModule,
    BillingScheduleModule,
    LeaseLifecycleScheduleModule,
    ImportsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: SystemReadyGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
