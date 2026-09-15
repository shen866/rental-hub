import { ImportBulkResult } from './entities/import-bulk-result.entity';
import { ImportCorrectionsService } from './import-corrections.service';
import { ImportLink } from './entities/import-link.entity';
import { ImportSource } from './entities/import-source.entity';
import { ImportRevision } from './entities/import-revision.entity';
import { ImportHandoverService } from './import-handover.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { BillsModule } from '../bills/bills.module';
import { LeaseDataModule } from '../leases/lease-data.module';
import { ImportRecord } from './entities/import-record.entity';
import { ImportBatch } from './entities/import-batch.entity';
import { ImportCorrection } from './entities/import-correction.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { HistoryImporter } from './importers/history-importer';
import { HistoryRowValidator } from './validators/history-row.validator';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { ImportReadingService } from './import-reading.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ImportBulkResult,
      ImportBatch,
      ImportCorrection,
      ImportRecord,
      ImportLink,
      ImportSource,
      ImportRevision,
    ]),
    BillsModule,
    ApartmentsModule,
    LeaseDataModule,
  ],
  controllers: [ImportsController],
  providers: [
    ImportCorrectionsService,
    ImportReadingService,
    ImportsService,
    ImportHandoverService,
    HistoryExcelParser,
    HistoryRowValidator,
    HistoryImporter,
  ],
})
export class ImportsModule {}
