import { IsMobilePhone, IsString, MinLength } from 'class-validator';

/** 登录请求 */
export class LoginDto {
  @IsMobilePhone('zh-CN')
  phone: string;

  @IsString()
  @MinLength(6)
  password: string;
}
