import { IsString, MinLength } from 'class-validator';

/** 修改密码请求 */
export class ChangePasswordDto {
  @IsString()
  oldPassword: string;

  @IsString()
  @MinLength(6)
  newPassword: string;
}
