import { TypeOrmModule } from '@nestjs/typeorm';
import { Renovation } from './entities/renovation.entity';
import { Module } from '@nestjs/common';
import { RenovationQueryService } from './services/renovation-query.service';

@Module({
  imports: [TypeOrmModule.forFeature([Renovation])],
  providers: [RenovationQueryService],
  exports: [RenovationQueryService],
})
export class RenovationDataModule {}
