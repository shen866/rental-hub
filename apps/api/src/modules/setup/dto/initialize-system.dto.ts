import { IntersectionType } from '@nestjs/swagger';
import { ContactPhoneDto } from '../../../common/dto/contact-phone.dto';
import { LoginAccountDto } from '../../../common/dto/login-account.dto';
import { IsOptional, IsString, Length } from 'class-validator';
import { StrongPassword } from '../../../common/decorators/strong-password.decorator';

/** 首次初始化请求：创建组织信息与首个 owner 账号 */
export class InitializeSystemDto extends IntersectionType(
  LoginAccountDto,
  ContactPhoneDto,
) {
  /** 单组织安装时填写 */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  organizationName?: string;

  /** 管理员姓名 */
  @IsString()
  @Length(1, 50)
  username: string;

  /** 登录密码：8–72 位，须同时包含字母和数字 */
  @StrongPassword()
  password: string;

  /** 确认密码（须与密码一致） */
  @IsString()
  confirmPassword: string;

  /** 初始化令牌（服务端配置 SETUP_TOKEN 时必填） */
  @IsOptional()
  @IsString()
  setupToken?: string;
}
