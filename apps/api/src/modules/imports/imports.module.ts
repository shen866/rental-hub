import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BillsModule } from '../bills/bills.module';
import { ImportBatch } from './entities/import-batch.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { HistoryImporter } from './importers/history-importer';
import { HistoryRowValidator } from './validators/history-row.validator';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

@Module({
  imports: [TypeOrmModule.forFeature([ImportBatch]), BillsModule],
  controllers: [ImportsController],
  providers: [
    ImportsService,
    HistoryExcelParser,
    HistoryRowValidator,
    HistoryImporter,
  ],
})
export class ImportsModule {}
