import { ImportHandoverService } from './import-handover.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { BillsModule } from '../bills/bills.module';
import { LeaseDataModule } from '../leases/lease-data.module';
import { ImportRecord } from './entities/import-record.entity';
import { ImportBatch } from './entities/import-batch.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { HistoryImporter } from './importers/history-importer';
import { HistoryRowValidator } from './validators/history-row.validator';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { ImportReadingService } from './import-reading.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ImportBatch, ImportRecord]),
    BillsModule,
    ApartmentsModule,
    LeaseDataModule,
  ],
  controllers: [ImportsController],
  providers: [
    ImportReadingService,
    ImportsService,
    ImportHandoverService,
    HistoryExcelParser,
    HistoryRowValidator,
    HistoryImporter,
  ],
})
export class ImportsModule {}
