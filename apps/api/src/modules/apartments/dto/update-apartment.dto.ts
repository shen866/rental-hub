import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNumber,
  IsPositive,
  Max,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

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

  /** 新签租约默认水费单价，传 null 清除。 */
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(99999999.99)
  defaultWaterUnitPrice?: number | null;

  /** 新签租约默认电费单价，传 null 清除。 */
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(99999999.99)
  defaultPowerUnitPrice?: number | null;
}
