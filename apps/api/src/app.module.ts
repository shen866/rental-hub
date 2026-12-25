import { WorkspaceModule } from './modules/workspace/workspace.module';
import { RateLimitStorage } from './common/guards/rate-limit-storage';
import { BusinessConnections } from './shared/database/business-context';
import { BusinessInterceptor } from './common/interceptors/business.interceptor';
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
import { RentalPropertiesModule } from './modules/rental-properties/rental-properties.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { BillsModule } from './modules/bills/bills.module';
import { OperatingScopeModule } from './modules/operating-scope/operating-scope.module';
import { ApartmentGroupsModule } from './modules/apartment-groups/apartment-groups.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CheckoutsModule } from './modules/checkouts/checkouts.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { LandlordsModule } from './modules/landlords/landlords.module';
import { TenantAccountingModule } from './modules/accounting/leases-accounting.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { LandlordAccountingModule } from './modules/accounting/master-leases-accounting.module';
import { IdentityModule } from './modules/identity/identity.module';
import { ImportsModule } from './modules/imports/imports.module';
import { SetupModule } from './modules/setup/setup.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { DatabaseModule } from './shared/database/database.module';
import { HealthModule } from './health/health.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { WorkOrderAccountingModule } from './modules/accounting/work-orders-accounting.module';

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
    ThrottlerModule.forRootAsync({
      useFactory: () => ({
        storage: new RateLimitStorage(),
        throttlers: [{ ttl: 60_000, limit: 120 }],
      }),
    }),
    DatabaseModule,
    AuditModule,
    EventsModule,
    HealthModule,
    IdentityModule,
    AuthModule,
    SetupModule,
    RentalPropertiesModule,
    TenantsModule,
    BillsModule,
    BookingsModule,
    ApartmentGroupsModule,
    OperatingScopeModule,
    WorkspaceModule,
    TenantAccountingModule,
    CheckoutsModule,
    LandlordsModule,
    LandlordAccountingModule,
    ExpensesModule,
    LedgerModule,
    RemindersModule,
    WorkOrderAccountingModule,
    ImportsModule,
    DailyBillingModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: SystemReadyGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    BusinessConnections,
    BusinessInterceptor,
    { provide: APP_INTERCEPTOR, useExisting: BusinessInterceptor },
    { provide: APP_INTERCEPTOR, useClass: OperationAuditInterceptor },
  ],
})
export class AppModule {}
