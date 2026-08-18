import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { OrganizationStatus } from '../../organizations/entities/organization.entity';

/** 平台管理员更新组织请求 */
export class AdminUpdateOrganizationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsEnum(OrganizationStatus)
  status?: OrganizationStatus;

  /** 传 null 表示取消订阅 */
  @IsOptional()
  @ValidateIf((dto: AdminUpdateOrganizationDto) => dto.planId !== null)
  @IsUUID()
  planId?: string | null;

  /** 传 null 表示长期有效 */
  @IsOptional()
  @ValidateIf((dto: AdminUpdateOrganizationDto) => dto.planExpiresAt !== null)
  @IsDateString()
  planExpiresAt?: string | null;
}
