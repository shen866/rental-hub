import { ImportModelController } from './controllers/import-model.controller';
import { ImportModelService } from './services/import-model.service';
import { ImportModel, ImportTemplate } from './entities/import-model.entity';
import { LeaseContinuationModule } from '../accounting/lease-continuation.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { AuditModule } from '../audit/audit.module';
import { LandlordsModule } from '../landlords/landlords.module';
import { LeaseDepositModule } from '../deposit-accounts/lease-deposit.module';
import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { MasterLeaseLifecycleModule } from '../master-leases/master-lease-lifecycle.module';
import { TenantsModule } from '../tenants/tenants.module';
import { MasterLeaseDepositModule } from '../deposit-accounts/master-lease-deposit.module';
import { BillsModule } from '../bills/bills.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { ImportBatch } from './entities/import-batch.entity';
import { ApartmentMasterLeaseImporter } from './importers/apartment-master-lease-importer';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { HistoryImporter } from './importers/history-importer';
import { MigrationImporter } from './importers/migration-importer';
import { OperationImporter } from './importers/operation-importer';
import { ApartmentImportRowValidator } from './validators/apartment-import-row.validator';
import { HistoryRowValidator } from './validators/history-row.validator';
import { MigrationImportsController } from './controllers/migration-imports.controller';
import { ImportsService } from './services/imports.service';

/**
 * 数据迁移：单 Excel 双工作表（公寓台账 + 租约台账）批次导入、在线编辑、提交即启用经营。
 * 提交在同一事务内先落公寓（接管、启用经营）再落租约；旧迁入类型（租约/公寓）已无入口，
 * 存量批次保留作台账。
 */
@Module({
  imports: [
    AuditModule,
    TypeOrmModule.forFeature([ImportBatch, ImportModel, ImportTemplate]),
    RentalPropertiesModule,
    MasterLeaseDepositModule,
    MasterLeaseLifecycleModule,
    LeaseDepositModule,
    LeaseLifecycleModule,
    LeaseContinuationModule,
    TenantsModule,
    LandlordsModule,
    BillsModule,
    ExpensesModule,
  ],
  controllers: [MigrationImportsController, ImportModelController],
  providers: [
    ImportModelService,
    ImportsService,
    HistoryExcelParser,
    HistoryRowValidator,
    HistoryImporter,
    ApartmentImportRowValidator,
    ApartmentMasterLeaseImporter,
    MigrationImporter,
    OperationImporter,
  ],
})
export class ImportsModule {}
