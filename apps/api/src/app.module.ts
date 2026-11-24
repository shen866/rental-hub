import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { OperationAuditInterceptor } from './modules/audit/operation-audit.interceptor';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { DailyBillingModule } from './daily-billing/daily-billing.module';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import appConfig from './config/app.config';
import { SystemReadyGuard } from './common/guards/system-ready.guard';
import { EventsModule } from './modules/events/events.module';
import databaseConfig from './config/database.config';
import { validateEnv } from './config/env.validation';
import { ApartmentsModule } from './modules/apartments/apartments.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { BillsModule } from './modules/bills/bills.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CheckoutsModule } from './modules/checkouts/checkouts.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { LandlordsModule } from './modules/landlords/landlords.module';
import { LeasesModule } from './modules/leases/leases.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { MasterLeasesModule } from './modules/master-leases/master-leases.module';
import { IdentityModule } from './modules/identity/identity.module';
import { ImportsModule } from './modules/imports/imports.module';
import { InvestmentsModule } from './modules/investments/investments.module';
import { SetupModule } from './modules/setup/setup.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { DatabaseModule } from './shared/database/database.module';
import { HealthModule } from './health/health.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { WorkOrdersModule } from './modules/work-orders/work-orders.module';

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
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 120 }] }),
    DatabaseModule,
    AuditModule,
    EventsModule,
    HealthModule,
    IdentityModule,
    AuthModule,
    SetupModule,
    ApartmentsModule,
    TenantsModule,
    BillsModule,
    BookingsModule,
    LeasesModule,
    CheckoutsModule,
    LandlordsModule,
    MasterLeasesModule,
    ExpensesModule,
    LedgerModule,
    RemindersModule,
    WorkOrdersModule,
    ImportsModule,
    InvestmentsModule,
    DailyBillingModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: SystemReadyGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: OperationAuditInterceptor },
  ],
})
export class AppModule {}
