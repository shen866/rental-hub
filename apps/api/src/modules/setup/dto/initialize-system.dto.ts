import { Matches, IsOptional, IsString, Length } from 'class-validator';
import { StrongPassword } from '../../../common/decorators/strong-password.decorator';

/** 首次初始化请求：创建首位系统管理员 */
export class InitializeSystemDto {
  /** 首次登录时验证管理员手机号。 */
  @Matches(/^1[3-9]\d{9}$/) account: string;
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
