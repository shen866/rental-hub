import { NullableTextField } from '../../../common/decorators/nullable-text-field.decorator';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

/** 更新租客请求（全部字段可选） */
export class UpdateTenantDto {
  @NullableTextField()
  @IsString()
  @IsNotEmpty()
  name?: string | null;

  @NullableTextField()
  @Matches(/^1\d{10}$/, { message: '手机号格式不正确' })
  phone?: string | null;

  @NullableTextField()
  @IsString()
  idNumber?: string | null;

  @NullableTextField()
  @IsString()
  emergencyContact?: string | null;

  @NullableTextField()
  @IsString()
  note?: string | null;
}
