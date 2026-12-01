import { ApiProperty } from '@nestjs/swagger';
import { memberPermissions } from '../permissions.constants';
import type { Role } from '../entities/role.entity';
import type { User } from '../entities/user.entity';

export type SafeRole = Pick<
  Role,
  'id' | 'code' | 'name' | 'description' | 'permissions' | 'system'
>;

export class UserResponseDto {
  id: string;
  account: string;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;
  username: string;
  roleId: string | null;
  additionalRoleIds?: string[];
  role: SafeRole | null;
  disabledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toUserResponse(user: User): UserResponseDto {
  return {
    id: user.id,
    account: user.account,
    phone: user.phone,
    username: user.username,
    roleId: user.roleId ?? null,
    additionalRoleIds: user.additionalRoles?.map((role) => role.id) ?? [],
    role: user.role
      ? {
          ...user.role,
          permissions: memberPermissions(user),
        }
      : null,
    disabledAt: user.disabledAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
