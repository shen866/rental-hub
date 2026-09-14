import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BillCategory } from '../../bills/entities/bill-item.entity';
import { RentCycle } from '../../leases/entities/lease.entity';

export class ImportCorrectionItemDto {
  @IsEnum(BillCategory) category: BillCategory;
  @IsString() @MinLength(1) name: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amount: number;
  @IsDateString() periodStart: string;
  @IsDateString() periodEnd: string;
}
export class ImportBillCorrectionDto {
  @IsUUID() billId: string;
  @IsIn(['SPLIT', 'REPLACE']) mode: 'SPLIT' | 'REPLACE';
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ImportCorrectionItemDto)
  items: ImportCorrectionItemDto[];
}
export class ImportCorrectionDto {
  @IsInt() @Min(0) version: number;
  @IsString() @MinLength(1) @MaxLength(1000) reason: string;
  @IsOptional() @IsUUID() roomId?: string;
  @IsOptional() @IsUUID() tenantId?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsIn(['固定期限', '不定期', '待核实']) termType?: string;
  @IsOptional() @IsIn(['在住', '已退租', '待核实']) occupancy?: string;
  @IsOptional() @IsDateString() terminatedDate?: string;
  @IsOptional() @IsEnum(RentCycle) rentCycle?: RentCycle;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) rentAmount?: number;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportBillCorrectionDto)
  bills?: ImportBillCorrectionDto[];
}
export class ImportRevokeDto {
  @IsInt() @Min(0) version: number;
  @IsString() @MinLength(1) reason: string;
  @IsString() @MinLength(1) scopeToken: string;
}
export class ImportRevokePreviewDto {
  version: number;
  scopeToken: string;
  billIds: string[];
  readingIds: string[];
  batchIds: string[];
  blockers: string[];
}
