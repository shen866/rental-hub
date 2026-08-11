import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { OrgMemberStatus } from '../entities/org-member.entity';

/** 更新成员请求 */
export class UpdateMemberDto {
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @IsOptional()
  @IsEnum(OrgMemberStatus)
  status?: OrgMemberStatus;
}
