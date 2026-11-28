import { NullableTextField } from '../../../common/decorators/nullable-text-field.decorator';
import { IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';

/** 更新房东请求（全部字段可选） */
export class UpdateLandlordDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @NullableTextField()
  @Matches(/^1\d{10}$/, { message: '手机号格式不正确' })
  phone?: string | null;

  @NullableTextField()
  @IsString()
  idNumber?: string | null;

  @NullableTextField()
  @IsString()
  bankAccount?: string | null;

  @NullableTextField()
  @IsString()
  bankName?: string | null;

  @NullableTextField()
  @IsString()
  note?: string | null;
}
