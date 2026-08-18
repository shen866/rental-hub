import { IsEnum } from 'class-validator';
import { SystemRole } from '../../users/entities/user.entity';

/** 设置用户系统角色请求 */
export class SetSystemRoleDto {
  @IsEnum(SystemRole)
  systemRole: SystemRole;
}
