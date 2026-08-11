import { IsMobilePhone, IsString, MinLength } from 'class-validator';

/** 注册请求 */
export class RegisterDto {
  @IsMobilePhone('zh-CN')
  phone: string;

  @IsString()
  @MinLength(2)
  username: string;

  @IsString()
  @MinLength(6)
  password: string;
}
