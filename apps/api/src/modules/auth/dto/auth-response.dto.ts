import { ApiProperty } from '@nestjs/swagger';
/** 脱敏后的登录用户信息（不含密码散列） */
export class AuthUserDto {
  id: string;

  account: string;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;

  username: string;

  /** 关联角色 ID（独立部署模式下角色为系统全局配置） */
  roleId?: string | null;

  /** 关联角色（包含 name 与 permissions） */
  role?: {
    id: string;
    code: string;
    name: string;
    description?: string | null;
    permissions: string[];
    system: boolean;
  } | null;

  /** 停用时间；非空表示账号不可登录 */
  disabledAt?: Date | null;

  createdAt: Date;

  updatedAt: Date;
}

/** 注册/登录响应：JWT 访问令牌 + 脱敏用户信息 */
export class AuthResponseDto {
  /** JWT 访问令牌 */
  accessToken: string;

  user: AuthUserDto;
}

/** 当前登录用户信息 */
export class ProfileResponseDto {
  id: string;

  account: string;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;

  username: string;

  /** 关联角色 ID */
  roleId?: string | null;

  /** 关联角色信息 */
  role?: {
    id: string;
    code: string;
    name: string;
    permissions: string[];
  } | null;
}
