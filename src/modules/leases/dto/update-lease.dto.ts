import { Type } from 'class-transformer';
import {
  IsArray,
  IsNumber,
  IsOptional,
  IsPositive,
  ValidateNested,
} from 'class-validator';
import { LeaseFeeItemDto } from './create-lease.dto';

/** 更新租约请求（仅 ACTIVE 租约可变更；提供 fees 时整体替换） */
export class UpdateLeaseDto {
  @IsOptional()
  @IsNumber()
  @IsPositive()
  rentAmount?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  waterUnitPrice?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  powerUnitPrice?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LeaseFeeItemDto)
  fees?: LeaseFeeItemDto[];
}
