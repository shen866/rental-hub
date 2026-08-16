import { SystemRole } from '../../users/entities/user.entity';

/** 脱敏后的登录用户信息（不含密码散列） */
export class AuthUserDto {
  id: string;

  /** 登录手机号，全局唯一 */
  phone: string;

  username: string;

  /** 系统级角色：普通用户 / 系统管理员 */
  systemRole: SystemRole;

  /** 密码最后修改时间，早于该时间签发的 JWT 一律失效 */
  passwordChangedAt?: Date | null;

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

  /** 登录手机号 */
  phone: string;

  username: string;

  /** 系统级角色：普通用户 / 系统管理员 */
  systemRole: SystemRole;
}
