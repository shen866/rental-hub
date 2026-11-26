import { effectivePermissions } from '../permissions.constants';
import type { Role } from '../entities/role.entity';
import type { User } from '../entities/user.entity';

export type SafeRole = Pick<
  Role,
  'id' | 'code' | 'name' | 'description' | 'permissions' | 'system'
>;

export class UserResponseDto {
  id: string;
  phone: string;
  username: string;
  roleId: string | null;
  role: SafeRole | null;
  disabledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toUserResponse(user: User): UserResponseDto {
  return {
    id: user.id,
    phone: user.phone,
    username: user.username,
    roleId: user.roleId ?? null,
    role: user.role
      ? { ...user.role, permissions: effectivePermissions(user.role) }
      : null,
    disabledAt: user.disabledAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
