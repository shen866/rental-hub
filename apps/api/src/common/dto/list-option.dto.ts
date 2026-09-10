import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';

/**
 * 通用字典项：下拉框/筛选器只需要 id 与名称。
 * 各域的 options 接口返回本类型的子集，避免把完整实体（含关联）拉给选择器。
 */
export class ListOptionDto {
  @ApiProperty({ description: '选项值' })
  id: string;

  @ApiProperty({ description: '选项显示名' })
  name: string;
}

/** Swagger 用：描述字典列表响应外层（配合 @ApiOkResponse 使用） */
export function ListOptionsResponse<T>(ItemClass: new () => T) {
  const name = `ListOptions${ItemClass.name}`;
  class ListOptions {
    @ApiProperty({ type: ItemClass, isArray: true })
    @Type(() => ItemClass)
    @ValidateNested({ each: true })
    items: T[];

    @ApiProperty()
    total: number;
  }
  Object.defineProperty(ListOptions, 'name', { value: name });
  return ListOptions;
}
