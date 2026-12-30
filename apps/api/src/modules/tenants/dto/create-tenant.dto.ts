import { NullableTextField } from '../../../common/decorators/nullable-text-field.decorator';
import { IsOptional, IsString, Matches } from 'class-validator';

/** 创建租客请求 */
export class CreateTenantDto {
  @NullableTextField()
  @IsString()
  name?: string | null;

  @NullableTextField()
  @Matches(/^1\d{10}$/, { message: '手机号格式不正确' })
  phone?: string | null;

  @IsOptional()
  @IsString()
  idNumber?: string;

  @IsOptional()
  @IsString()
  emergencyContact?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
