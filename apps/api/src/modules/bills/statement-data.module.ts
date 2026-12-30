import { Module } from '@nestjs/common';
import { StatementDataService } from './services/statement-data.service';
@Module({ providers: [StatementDataService], exports: [StatementDataService] })
export class StatementDataModule {}
