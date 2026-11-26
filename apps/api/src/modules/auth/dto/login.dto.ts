import { LoginAccountDto } from '../../../common/dto/login-account.dto';
import { IsString, MinLength } from 'class-validator';

/** 登录请求 */
export class LoginDto extends LoginAccountDto {
  @IsString()
  @MinLength(6)
  password: string;
}
