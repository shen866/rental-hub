import { IsMobilePhone, IsOptional, IsString, Length } from 'class-validator';
import { StrongPassword } from '../../../common/decorators/strong-password.decorator';

/** 首次初始化请求：创建组织信息与首个 owner 账号 */
export class InitializeSystemDto {
  /** 组织名称 */
  @IsString()
  @Length(1, 100)
  organizationName: string;

  /** 管理员姓名 */
  @IsString()
  @Length(1, 50)
  username: string;

  /** 管理员手机号（登录账号） */
  @IsMobilePhone('zh-CN')
  phone: string;

  /** 登录密码：12–72 位，须同时包含字母和数字 */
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
