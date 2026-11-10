import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { PricingMode } from '../entities/apartment.entity';

/** 更新公寓请求（全部字段可选） */
export class UpdateApartmentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  address?: string;

  @IsOptional()
  @IsInt()
  floors?: number;

  @IsOptional()
  @IsEnum(PricingMode)
  pricingMode?: PricingMode;
}
