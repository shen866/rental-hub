import { Module } from '@nestjs/common';
import { PropertyQueryService } from './property-query.service';
@Module({ providers: [PropertyQueryService], exports: [PropertyQueryService] })
export class PropertyDataModule {}
