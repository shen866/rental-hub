import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ImportBatch } from './entities/import-batch.entity';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { HistoryImporter } from './importers/history-importer';
import { HistoryRowValidator } from './validators/history-row.validator';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

/** 历史租约迁入：批次导入、在线编辑、提交即启用经营 */
@Module({
  imports: [TypeOrmModule.forFeature([ImportBatch])],
  controllers: [ImportsController],
  providers: [
    ImportsService,
    HistoryExcelParser,
    HistoryRowValidator,
    HistoryImporter,
  ],
})
export class ImportsModule {}
