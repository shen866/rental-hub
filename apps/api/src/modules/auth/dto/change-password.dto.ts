import { IsString } from 'class-validator';
import { StrongPassword } from '../../../common/decorators/strong-password.decorator';

/** 修改密码请求 */
export class ChangePasswordDto {
  @IsString()
  oldPassword: string;

  @StrongPassword()
  newPassword: string;
}
