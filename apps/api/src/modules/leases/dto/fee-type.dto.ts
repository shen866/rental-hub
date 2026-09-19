import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** 新增附加费类型 */
export class CreateFeeTypeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  name: string;
}

/** 重命名附加费类型 */
export class UpdateFeeTypeDto {
  @IsString()
  @IsOptional()
  @MaxLength(20)
  name?: string;
}
