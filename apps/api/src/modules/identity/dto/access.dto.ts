import { StrongPassword } from '../../../common/decorators/strong-password.decorator';
import {
  IsUUID,
  IsOptional,
  IsNumber,
  IsPositive,
  IsBoolean,
  IsInt,
  Min,
  Max,
  Matches,
  IsString,
  MaxLength,
  IsIn,
  ValidateIf,
  IsArray,
  ArrayUnique,
} from 'class-validator';
export class SelectApartmentDto {
  @IsUUID() apartmentId: string;
}
export class ProvisionApartmentDto {
  @IsUUID() requestId: string;
  @IsString() @Matches(/\S/) @MaxLength(100) name: string;
  @IsString() @Matches(/\S/) @MaxLength(200) address: string;
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^\d{6}$/)
  countyCode?: string;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(99999999.99)
  defaultWaterUnitPrice?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(99999999.99)
  defaultPowerUnitPrice?: number;
}
export class ApartmentPinDto {
  @IsBoolean() pinned: boolean;
}
export class ApartmentChoiceDto {
  isCreator: boolean;
  pinned: boolean;
  remainingRooms?: number;
  members: number;
  rooms: number;
  apartmentId: string;
  membershipId: string;
  roleId: string;
  roleCode: string;
  systemRole: boolean;
  name: string;
  address: string;
  addressDetail: string;
  role: string;
  isOwner: boolean;
}
export class ApartmentAuthorizationDto {
  membershipId: string;
  roleId: string;
  role: string;
  isOwner: boolean;
  permissions: string[];
}
export class ApartmentSessionDto extends ApartmentChoiceDto {
  apartmentToken: string;
  permissions: string[];
}
export class QuotaDto {
  apartments: number;
  members: number;
  rooms: number;
}
export class PlatformUserDto extends QuotaDto {
  smsRegistered: boolean;
  owned: number;
  ownedRooms: number;
  joined: number;
  roleIds: string[];
  roleNames: string[];
  overrides: QuotaDto;
  id: string;
  username: string;
  account: string;
  disabled: boolean;
  activated: boolean;
  grants: string[];
}
export class ServiceBreakDto {
  accessVersion: number;
  confirmed: boolean;
  suspendedAt: Date;
  restoredAt: Date;
}
export class PlatformApartmentDto {
  ownerId: string;
  owner: string;
  members: number;
  rooms: number;
  memberCount: number;
  roomCount: number;
  breaks: ServiceBreakDto[];
  apartmentId: string;
  name: string;
  address: string;
  addressDetail: string;
  suspended: boolean;
  accessVersion: number;
}
export class CredentialDto {
  token: string;
  expiresAt: Date;
}
export class ReasonDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(300)
  reason?: string;
}
export class CreatePlatformUserDto extends ReasonDto {
  @IsString() @Matches(/^[a-zA-Z][a-zA-Z0-9_.-]{2,49}$/) account: string;
  @IsString() @Matches(/\S/) @MaxLength(50) username: string;
  @StrongPassword() password: string;
}
export class ToggleDto extends ReasonDto {
  @IsBoolean() enabled: boolean;
}

export const permissionGroups = {
  系统概览: { overview: '查看概览', health: '运行状态' },
  用户管理: { accounts: '查看用户', status: '停用与恢复用户' },
  角色管理: {
    roles: '查看角色',
    roleCreate: '新建角色',
    roleEdit: '编辑角色',
    roleDelete: '删除角色',
    assign: '分配角色',
  },
  公寓管理: { access: '查看公寓', suspend: '停用公寓', restore: '恢复与补跑' },
  配额管理: {
    quota: '查看默认配额',
    userQuota: '调整用户额度',
    apartmentQuota: '调整公寓成员上限',
    defaults: '修改默认配额',
  },
  系统配置: {
    model: '查看模型配置',
    modelEdit: '修改模型配置',
    modelProbe: '测试模型连接',
  },
  操作日志: { audit: '查看操作日志', exportAudit: '导出日志' },
};
export const requires: Record<string, string[]> = {
  status: ['accounts'],
  roleCreate: ['roles'],
  roleEdit: ['roles'],
  roleDelete: ['roles'],
  assign: ['accounts', 'roles'],
  suspend: ['access'],
  restore: ['access'],
  userQuota: ['accounts'],
  apartmentQuota: ['access'],
  defaults: ['quota'],
  modelEdit: ['model'],
  modelProbe: ['model'],
  exportAudit: ['audit'],
};
export const catalog = Object.entries(permissionGroups).flatMap(
  ([group, entries]) =>
    Object.entries(entries).map(([key, label]) => ({
      group,
      key,
      label,
      requires: requires[key] ?? [],
    })),
);
export class SystemPermissionDto {
  group: string;
  key: string;
  label: string;
  requires: string[];
}
export class SystemRoleDto {
  enabled: boolean;
  id: string;
  name: string;
  description: string;
  permissions: string[];
  assigned: number;
}
export class SystemRolesDto {
  catalog: SystemPermissionDto[];
  roles: SystemRoleDto[];
}
export class SaveSystemRoleDto extends ReasonDto {
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() enabled?: boolean;
  @ValidateIf((_, v) => v !== undefined) @IsUUID() id?: string;
  @IsString() @Matches(/\S/) @MaxLength(100) name: string;
  @IsString() @MaxLength(300) description: string;
  @IsArray()
  @ArrayUnique()
  @IsIn(catalog.map((p) => p.key), { each: true })
  permissions: string[];
}
export class AssignSystemRolesDto extends ReasonDto {
  @IsArray() @ArrayUnique() @IsUUID('all', { each: true }) roleIds: string[];
}
export class HandoverDto extends ReasonDto {
  @IsString() @Matches(/\S/) @MaxLength(72) password: string;
}
export class SaveQuotaDto extends ReasonDto {
  @IsIn(['defaults', 'user', 'apartment']) scope: string;
  @ValidateIf((_, v) => v !== undefined) @IsUUID() id?: string;
  /** -2 跟随默认，-1 不限，非负数表示上限 */
  @IsInt() @Min(-2) @Max(2147483647) apartments: number;
  @IsInt() @Min(-2) @Max(2147483647) members: number;
  @IsInt() @Min(-2) @Max(2147483647) rooms: number;
}
export class PhoneAppealDto {
  id: string;
  userId: string;
  phone: string;
  expiresAt: Date;
}
export class SystemOverviewDto {
  users: number;
  apartments: number;
  rooms: number;
  fullUsers: number;
  exceededUsers: number;
  fullMembers: number;
  fullRooms: number;
  exceeded: number;
}
export class AccessStatusDto extends ToggleDto {
  @IsInt() @Min(0) expectedVersion: number;
}
export class ApartmentSettingsDto {
  @IsInt() @Min(0) @Max(30) billingLeadDays: number;
  @IsInt() @Min(0) @Max(30) meterReadingReminderDays: number;
  @IsBoolean() skipWorkOrderAcceptance: boolean;
}
export class DelegateMembersDto {
  @IsBoolean() enabled: boolean;
}
export class AssignedRolesDto {
  @IsUUID() roleId: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  additionalRoleIds?: string[];
}
export class InviteAccountDto extends AssignedRolesDto {
  @Matches(/^1[3-9]\d{9}$/) phone: string;
}
export class MemberStatusDto {
  @IsBoolean() disabled: boolean;
}
export class AcceptInvitationDto {
  @IsUUID() invitationId: string;
  @IsString() @Matches(/^[a-f0-9]{64}$/) token: string;
}
export class InvitationDto {
  /** 受邀岗位当前可授予的权限并集，不包含单独委派的成员管理权。 */
  permissions: string[];
  id: string;
  name: string;
  address: string;
  addressDetail: string;
  roles: string[];
  expiresAt: Date;
  inviter: string;
}
export class RoleChangeDto {
  name: string;
  permissions: string[];
  createdAt: Date;
  actor: string;
  action: string;
}
export class TeamMemberDto {
  canManageMembers: boolean;
  manageable: boolean;
  canTakeOwnership: boolean;
  roleId: string;
  additionalRoleIds: string[];
  membershipId: string;
  username: string;
  account: string;
  disabled: boolean;
  isOwner: boolean;
  roles: string[];
}
export class ApartmentRoleDto {
  assignable: boolean;
  id: string;
  name: string;
  code: string;
  permissions: string[];
  system: boolean;
}
export class PendingInviteDto {
  id: string;
  account: string;
  expiresAt: Date;
  roles: string[];
}
export class TeamDto {
  memberLimit: number;
  history: RoleChangeDto[];
  members: TeamMemberDto[];
  roles: ApartmentRoleDto[];
  catalog: string[];
  invitations: PendingInviteDto[];
}
export class PlatformLogDto {
  summary: string;
  action: string;
  actorId: string;
  targetId: string;
  createdAt: Date;
  reason: string;
}
