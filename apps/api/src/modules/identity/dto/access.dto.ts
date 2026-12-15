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
import { LoginAccountDto } from '../../../common/dto/login-account.dto';
import { StrongPassword } from '../../../common/decorators/strong-password.decorator';

export class SelectApartmentDto {
  @IsUUID() apartmentId: string;
}
export class ProvisionApartmentDto {
  @IsUUID() requestId: string;
  @IsString() @Matches(/\S/) @MaxLength(100) name: string;
  @IsString() @Matches(/\S/) @MaxLength(200) address: string;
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
export class ApartmentChoiceDto {
  apartmentId: string;
  membershipId: string;
  roleId: string;
  roleCode: string;
  systemRole: boolean;
  name: string;
  address: string;
  role: string;
  isOwner: boolean;
}
export class ApartmentSessionDto extends ApartmentChoiceDto {
  apartmentToken: string;
  permissions: string[];
}
export class PlatformUserDto {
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
  breaks: ServiceBreakDto[];
  apartmentId: string;
  name: string;
  address: string;
  suspended: boolean;
  accessVersion: number;
}
export class NewAccountDto extends LoginAccountDto {
  @IsString() @Matches(/\S/) @MaxLength(50) username: string;
}
export class CredentialDto {
  token: string;
  expiresAt: Date;
}
export class CheckCredentialDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) token: string;
}
export class CredentialAccountDto {
  account: string;
}
export class RedeemCredentialDto extends CheckCredentialDto {
  @StrongPassword() newPassword: string;
}
export class ReasonDto {
  @IsString() @Matches(/\S/) @MaxLength(300) reason: string;
}
export class ToggleDto extends ReasonDto {
  @IsBoolean() enabled: boolean;
}
export const platformPermissions = [
  'admin',
  'accounts',
  'grant-create',
  'access',
  'audit',
  'model',
  'create',
];
export class GrantDto extends ToggleDto {
  @IsIn(platformPermissions) permission: string;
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
  @IsString() @Matches(/^\S+$/) @MaxLength(100) account: string;
}
export class MemberStatusDto {
  @IsBoolean() disabled: boolean;
}
export class AcceptInvitationDto {
  @IsUUID() invitationId: string;
  @IsString() @Matches(/^[a-f0-9]{64}$/) token: string;
}
export class InvitationDto {
  id: string;
  name: string;
  address: string;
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
