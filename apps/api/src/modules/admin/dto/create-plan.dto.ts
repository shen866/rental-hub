import {
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';

/** 创建套餐请求 */
export class CreatePlanDto {
  /** 套餐编码（小写字母/数字/中划线） */
  @Matches(/^[a-z0-9-]+$/)
  code: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  /** 额度限制，如 {"maxApartments":50,"maxMembers":5} */
  @IsOptional()
  @IsObject()
  limits?: Record<string, number>;

  /** 月价格（元） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;
}
