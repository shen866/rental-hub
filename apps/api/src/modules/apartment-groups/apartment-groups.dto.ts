import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  NotEquals,
  ValidateNested,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class GroupVersionDto {
  @IsInt() @Min(1) version: number;
}
export class GroupItemsDto {
  /** 按显示顺序提交，空数组表示清空可见公寓。 */
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsUUID('4', { each: true })
  @ArrayUnique((id: unknown) =>
    typeof id === 'string' ? id.toLowerCase() : id,
  )
  apartmentIds: string[];
}
export class CreateApartmentGroupDto extends GroupItemsDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/)
  @MaxLength(50)
  @NotEquals('全部公寓')
  name: string;
}
export class RenameApartmentGroupDto extends GroupVersionDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/)
  @MaxLength(50)
  @NotEquals('全部公寓')
  name: string;
}
export class ReplaceGroupItemsDto extends GroupItemsDto {
  @IsInt() @Min(1) version: number;
}
export class OrderedGroupDto extends GroupVersionDto {
  @IsUUID('4') id: string;
}
export class ReorderApartmentGroupsDto {
  /** 全部自定义组合及各自的当前版本。 */
  @ApiProperty({ type: [OrderedGroupDto] })
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => OrderedGroupDto)
  groups: OrderedGroupDto[];
}
export class GroupApartmentDto {
  apartmentId: string;
  name: string;
}
export class ApartmentGroupDto {
  id: string;
  name: string;
  version: number;
  sortOrder: number;
  apartmentCount: number;
  /** 仅统计有房源查看权限的公寓。 */
  roomCount: number;
  roomScopeCount: number;
  @ApiProperty({ type: [GroupApartmentDto] })
  apartments: GroupApartmentDto[];
}
