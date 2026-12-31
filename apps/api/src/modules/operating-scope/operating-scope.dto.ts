import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { PERMISSIONS } from '../identity/permissions.constants';

const scopeTypes = ['ALL', 'GROUP', 'APARTMENT'] as const;
export type OperatingPermission =
  (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export class ScopeSelectionDto {
  @ApiProperty({
    enum: scopeTypes,
    description: '全部公寓、自定义组合或单个公寓',
  })
  @IsIn(scopeTypes)
  type: (typeof scopeTypes)[number];

  @ApiPropertyOptional({
    format: 'uuid',
    description: '组合或公寓 ID，选择全部公寓时不传',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID('4')
  id?: string;

  @ApiPropertyOptional({
    type: [String],
    description: '页面筛选，省略表示不限制，空数组表示不选任何公寓',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayUnique((id: unknown) =>
    typeof id === 'string' ? id.toLowerCase() : id,
  )
  @IsUUID('4', { each: true })
  apartmentIds?: string[];
}

export class ResolveOperatingScopeDto extends ScopeSelectionDto {
  @ApiProperty({
    enum: Object.values(PERMISSIONS),
    description: '预览指定操作的可用公寓，业务接口独立校验所需权限',
  })
  @IsIn(Object.values(PERMISSIONS))
  permission: OperatingPermission;
}

export class OperatingApartmentDto {
  apartmentId: string;
  name: string;
  address: string;
  addressDetail: string;
  membershipId: string;
  memberVersion: number;
  accessVersion: number;
  permissions: string[];
}

export class OperatingScopeDto {
  accountId: string;
  sessionVersion: number;
  @ApiPropertyOptional({ description: '仅自定义组合返回组合版本' })
  groupVersion?: number;
  @ApiProperty({ type: [OperatingApartmentDto] })
  apartments: OperatingApartmentDto[];
}
