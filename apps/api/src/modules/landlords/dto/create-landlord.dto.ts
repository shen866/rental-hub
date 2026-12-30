import { NullableTextField } from '../../../common/decorators/nullable-text-field.decorator';
import { IsOptional, IsString, Matches } from 'class-validator';

/** 创建房东请求 */
export class CreateLandlordDto {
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
  bankAccount?: string;

  @IsOptional()
  @IsString()
  bankName?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
