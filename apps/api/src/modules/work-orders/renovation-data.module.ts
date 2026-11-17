import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkOrder } from './entities/work-order.entity';
import { Module } from '@nestjs/common';
import { RenovationQueryService } from './services/renovation-query.service';

@Module({
  imports: [TypeOrmModule.forFeature([WorkOrder])],
  providers: [RenovationQueryService],
  exports: [RenovationQueryService],
})
export class RenovationDataModule {}
