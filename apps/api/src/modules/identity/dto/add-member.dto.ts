import { IsNotEmpty, IsString } from 'class-validator';
import { StrongPassword } from '../../../common/decorators/strong-password.decorator';

/** 系统添加成员 DTO：直接创建账号（管理员创建用户） */
export class AddMemberDto {
  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsString()
  @IsNotEmpty()
  username: string;

  @StrongPassword()
  password: string;

  @IsString()
  @IsNotEmpty()
  roleId: string;
}
