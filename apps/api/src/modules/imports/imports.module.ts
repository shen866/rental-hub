import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { BillsModule } from '../bills/bills.module';
import { LeaseDataModule } from '../leases/lease-data.module';
import { ImportBatch } from './entities/import-batch.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { HistoryImporter } from './importers/history-importer';
import { HistoryContextValidator } from './validators/history-context.validator';
import { HistoryRowValidator } from './validators/history-row.validator';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ImportBatch]),
    BillsModule,
    ApartmentsModule,
    LeaseDataModule,
  ],
  controllers: [ImportsController],
  providers: [
    ImportsService,
    HistoryExcelParser,
    HistoryRowValidator,
    HistoryContextValidator,
    HistoryImporter,
  ],
})
export class ImportsModule {}
