import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { StrongPassword } from '../../../common/decorators/strong-password.decorator';

export class RegistrationPhoneDto {
  /** 中国大陆手机号，同时作为登录账号 */
  @Matches(/^1[3-9]\d{9}$/, { message: '请输入正确的手机号' })
  phone: string;
}

export class SmsRegistrationDto extends RegistrationPhoneDto {
  @IsString() @Matches(/\S/) @MaxLength(100) username: string;

  /** 六位短信验证码 */
  @Matches(/^\d{6}$/, { message: '请输入六位验证码' })
  code: string;

  @StrongPassword() password: string;
}

export class SmsPasswordDto {
  /** 六位短信验证码 */
  @Matches(/^\d{6}$/, { message: '请输入六位验证码' })
  code: string;

  @StrongPassword() newPassword: string;
}

export class AccessCodeDto extends RegistrationPhoneDto {
  @IsIn(['login', 'recover']) purpose: string;
}
export class PhoneCodeDto extends RegistrationPhoneDto {
  @Matches(/^\d{6}$/) code: string;
}
export class RecoveryDto extends PhoneCodeDto {
  @StrongPassword() newPassword: string;
}
export class BindPhoneDto extends PhoneCodeDto {
  @IsOptional() @Matches(/^\d{6}$/) oldCode?: string;
  @IsString() @Matches(/\S/) @MaxLength(72) password: string;
}
