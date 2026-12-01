import { IntersectionType } from '@nestjs/swagger';
import { ContactPhoneDto } from '../../../common/dto/contact-phone.dto';
import { LoginAccountDto } from '../../../common/dto/login-account.dto';
import {
  IsArray,
  ArrayUnique,
  IsUUID,
  IsOptional,
  IsNotEmpty,
  IsString,
} from 'class-validator';
import { StrongPassword } from '../../../common/decorators/strong-password.decorator';

/** 系统添加成员 DTO：直接创建账号（管理员创建用户） */
export class AddMemberDto extends IntersectionType(
  LoginAccountDto,
  ContactPhoneDto,
) {
  @IsString()
  @IsNotEmpty()
  username: string;

  @StrongPassword()
  password: string;

  @IsString()
  @IsNotEmpty()
  roleId: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  additionalRoleIds?: string[];
}
