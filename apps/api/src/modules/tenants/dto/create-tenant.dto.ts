import { IsOptional, IsString, Matches } from 'class-validator';

/** 创建租客请求 */
export class CreateTenantDto {
  @IsString()
  @Matches(/\S/)
  name: string;

  @Matches(/^1\d{10}$/, { message: '手机号格式不正确' })
  phone: string;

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
