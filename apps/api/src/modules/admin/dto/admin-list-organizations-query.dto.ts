import { IsEnum, IsOptional, IsString } from 'class-validator';
import { OrganizationStatus } from '../../organizations/entities/organization.entity';

/** 平台组织列表查询参数 */
export class AdminListOrganizationsQueryDto {
  /** 按名称模糊搜索 */
  @IsOptional()
  @IsString()
  keyword?: string;

  @IsOptional()
  @IsEnum(OrganizationStatus)
  status?: OrganizationStatus;
}
