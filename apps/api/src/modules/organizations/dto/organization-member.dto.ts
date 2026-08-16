import { OrgMemberStatus } from '../entities/org-member.entity';

/** 成员用户信息 */
export class OrganizationMemberUserDto {
  /** 用户 id */
  id: string;

  /** 手机号 */
  phone: string;

  /** 用户名 */
  username: string;
}

/** 成员角色信息 */
export class OrganizationMemberRoleDto {
  /** 角色 id */
  id: string;

  /** 角色编码 */
  code: string;

  /** 角色名称 */
  name: string;
}

/** 组织成员列表项 */
export class OrganizationMemberDto {
  /** 成员 id */
  id: string;

  /** 成员状态 */
  status: OrgMemberStatus;

  /** 加入时间 */
  createdAt: Date;

  /** 用户信息 */
  user: OrganizationMemberUserDto;

  /** 角色信息（未分配角色时为 null） */
  role: OrganizationMemberRoleDto | null;
}
