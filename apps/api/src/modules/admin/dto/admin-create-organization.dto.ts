import {
  IsDateString,
  IsMobilePhone,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateIf,
} from 'class-validator';

/** 平台管理员创建组织请求 */
export class AdminCreateOrganizationDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  /** 组织所有者手机号，未注册则自动开户 */
  @IsMobilePhone('zh-CN')
  ownerPhone: string;

  /** 所有者用户名（仅自动开户时生效） */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  ownerUsername?: string;

  /** 所有者初始密码（仅自动开户时生效，默认 123456） */
  @IsOptional()
  @IsString()
  @MinLength(6)
  ownerPassword?: string;

  @IsOptional()
  @ValidateIf((dto: AdminCreateOrganizationDto) => dto.planId !== null)
  @IsUUID()
  planId?: string | null;

  @IsOptional()
  @ValidateIf((dto: AdminCreateOrganizationDto) => dto.planExpiresAt !== null)
  @IsDateString()
  planExpiresAt?: string | null;
}
