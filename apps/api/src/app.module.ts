import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import appConfig from './config/app.config';
import databaseConfig from './config/database.config';
import { AdminModule } from './modules/admin/admin.module';
import { AgentModule } from './modules/agent/agent.module';
import { AuthModule } from './modules/auth/auth.module';
import { ApartmentsModule } from './modules/apartments/apartments.module';
import { BillsModule } from './modules/bills/bills.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { LandlordsModule } from './modules/landlords/landlords.module';
import { LeasesModule } from './modules/leases/leases.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { MasterLeasesModule } from './modules/master-leases/master-leases.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { DatabaseModule } from './shared/database/database.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: ['.env.local', '.env'],
      isGlobal: true,
      load: [appConfig, databaseConfig],
    }),
    DatabaseModule,
    UsersModule,
    AuthModule,
    OrganizationsModule,
    AdminModule,
    ApartmentsModule,
    TenantsModule,
    BillsModule,
    LeasesModule,
    LandlordsModule,
    MasterLeasesModule,
    ExpensesModule,
    LedgerModule,
    AgentModule,
  ],
})
export class AppModule {}
